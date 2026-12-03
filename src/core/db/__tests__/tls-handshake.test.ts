import { spawnSync } from "node:child_process";
import { generateKeyPairSync } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createConnection, createServer, type Server, type Socket } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { TLSSocket } from "node:tls";
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { databaseSsl } from "../tls";

// 用 openssl 自己簽一張假的根憑證與伺服器憑證 在本機起一個只做 TLS 握手的假資料庫
// 連線一律導到 127.0.0.1 主機名稱只用來驗證憑證 不碰任何外部主機
const CERT_HOST = "db.abcdefghijklmnop.supabase.co";
const SUPABASE_URL = `postgresql://postgres:s3cr3t@${CERT_HOST}:5432/postgres`;

let dir: string;
let fakeCa: string;
let server: Server;
let port: number;
let received: Buffer[];

function openssl(...args: string[]) {
  const result = spawnSync("openssl", args, { cwd: dir, encoding: "utf8" });
  if (result.error || result.status !== 0) throw new Error(`openssl ${args[0]} 失敗：${result.error?.message ?? result.stderr}`);
}

function writeKey(name: string) {
  const { privateKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  writeFileSync(join(dir, name), privateKey.export({ type: "pkcs8", format: "pem" }));
}

function issueCertificates() {
  writeKey("ca.key");
  writeKey("leaf.key");
  writeFileSync(
    join(dir, "ca.cnf"),
    ["[req]", "distinguished_name = dn", "prompt = no", "x509_extensions = v3_ca", "[dn]", "CN = Fake Root CA", "[v3_ca]", "basicConstraints = critical, CA:TRUE", "keyUsage = critical, keyCertSign, cRLSign", "subjectKeyIdentifier = hash"].join("\n"),
  );
  writeFileSync(
    join(dir, "leaf.cnf"),
    ["[req]", "distinguished_name = dn", "prompt = no", "[dn]", `CN = ${CERT_HOST}`, "[v3_leaf]", "basicConstraints = CA:FALSE", "keyUsage = critical, digitalSignature", "extendedKeyUsage = serverAuth", `subjectAltName = DNS:${CERT_HOST}`].join("\n"),
  );
  openssl("req", "-x509", "-new", "-key", "ca.key", "-config", "ca.cnf", "-days", "2", "-sha256", "-out", "ca.crt");
  openssl("req", "-new", "-key", "leaf.key", "-config", "leaf.cnf", "-out", "leaf.csr");
  openssl("x509", "-req", "-in", "leaf.csr", "-CA", "ca.crt", "-CAkey", "ca.key", "-set_serial", "2", "-days", "2", "-sha256", "-extfile", "leaf.cnf", "-extensions", "v3_leaf", "-out", "leaf.crt");
}

// 連線被直接關掉時 postgres 套件會一直重連 回一個登入失敗它才會放棄
function loginFailed(): Buffer {
  const fields = Buffer.from("SFATAL\0C28P01\0Mfake server\0\0", "latin1");
  const header = Buffer.alloc(5);
  header.write("E", "latin1");
  header.writeInt32BE(fields.length + 4, 1);
  return Buffer.concat([header, fields]);
}

/** 回答 SSLRequest 後做 TLS 握手 握手後收到的就是客戶端送出的登入資料 */
function fakeDatabase(): Promise<number> {
  const key = readFileSync(join(dir, "leaf.key"));
  const cert = readFileSync(join(dir, "leaf.crt"));
  server = createServer((raw: Socket) => {
    raw.on("error", () => {});
    raw.once("data", () => {
      raw.write("S");
      const secure = new TLSSocket(raw, { isServer: true, key, cert });
      secure.on("error", () => {});
      secure.on("data", (chunk: Buffer) => {
        received.push(chunk);
        secure.end(loginFailed());
      });
    });
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      resolve(typeof address === "object" && address ? address.port : 0);
    });
  });
}

/** 照網址的主機名稱驗證憑證 但連線實際接到本機的假資料庫 */
async function connectError(url: string, ssl: postgres.Options<Record<string, never>>["ssl"]): Promise<{ code?: string }> {
  // net.Socket 的 end 是多載 跟套件宣告的寫法對不上 實際上就是它要的 socket
  const socket = () => createConnection(port, "127.0.0.1") as unknown as postgres.SocketLike;
  const sql = postgres(url, { ssl, max: 1, connect_timeout: 5, onnotice: () => {}, socket });
  try {
    await sql`select 1`;
    return {};
  } catch (error) {
    return error as { code?: string };
  } finally {
    await sql.end({ timeout: 0 });
  }
}

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), "allhub-tls-"));
  issueCertificates();
  fakeCa = readFileSync(join(dir, "ca.crt"), "utf8");
  port = await fakeDatabase();
});

afterAll(async () => {
  await new Promise((resolve) => server?.close(resolve));
  rmSync(dir, { recursive: true, force: true });
});

beforeEach(() => {
  received = [];
});

describe("驗證憑證真的會擋下假的伺服器", () => {
  it("對照組：信任假的根憑證、主機名稱相符時握手成功，登入資料送到伺服器（假伺服器本身沒問題）", async () => {
    await connectError(SUPABASE_URL, { ca: fakeCa, rejectUnauthorized: true });

    expect(Buffer.concat(received).toString("latin1")).toContain("postgres");
  });

  it.each([
    ["網址沒有 sslmode", SUPABASE_URL],
    ["網址帶 sslmode=require", `${SUPABASE_URL}?sslmode=require`],
  ])("Supabase 的主機（%s）：伺服器的憑證不是 Supabase 的根憑證簽的，握手失敗，帳號密碼沒有送出", async (_name, url) => {
    const error = await connectError(url, databaseSsl(url));

    expect(error.code).toMatch(/^(SELF_SIGNED_CERT_IN_CHAIN|UNABLE_TO_VERIFY_LEAF_SIGNATURE|UNABLE_TO_GET_ISSUER_CERT_LOCALLY)$/);
    expect(received).toEqual([]);
  });

  it("其他主機（verify-full）：系統的 CA 不認得這張憑證，握手失敗，帳號密碼沒有送出", async () => {
    const url = `postgresql://postgres:s3cr3t@${CERT_HOST.replace(".supabase.co", ".example.com")}:5432/postgres`;
    const error = await connectError(url, databaseSsl(url));

    expect(error.code).toMatch(/^(SELF_SIGNED_CERT_IN_CHAIN|UNABLE_TO_VERIFY_LEAF_SIGNATURE|UNABLE_TO_GET_ISSUER_CERT_LOCALLY)$/);
    expect(received).toEqual([]);
  });

  it("主機名稱不符：就算是信任的根憑證簽的，連別的主機時也擋下", async () => {
    const error = await connectError(SUPABASE_URL.replace(CERT_HOST, "db.otherprojectref.supabase.co"), { ca: fakeCa, rejectUnauthorized: true });

    expect(error.code).toBe("ERR_TLS_CERT_ALTNAME_INVALID");
    expect(received).toEqual([]);
  });

  it("對照組：sslmode=require 只加密不驗證，同一台假伺服器照樣收到登入資料（所以不能只靠網址）", async () => {
    await connectError(`${SUPABASE_URL}?sslmode=require`, undefined);

    expect(Buffer.concat(received).toString("latin1")).toContain("postgres");
  });
});
