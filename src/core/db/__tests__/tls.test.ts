import { X509Certificate } from "node:crypto";
import postgres from "postgres";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SUPABASE_ROOT_CA } from "../supabase-ca";
import { databaseSsl, drizzleCredentials } from "../tls";

const VERIFY_SUPABASE = { ca: SUPABASE_ROOT_CA, rejectUnauthorized: true };
const POOLER = "postgresql://postgres.abcdefghijklmnop:pw@aws-0-ap-northeast-1.pooler.supabase.com:6543/postgres";
const DIRECT = "postgresql://postgres:pw@db.abcdefghijklmnop.supabase.co:5432/postgres";

describe("Supabase 的根憑證", () => {
  // 指紋是 Supabase 公布的 prod-ca-2021.crt 用 openssl 算出來的
  it("就是 Supabase Root 2021 CA：SHA-256 指紋對得上，是自簽的 CA，2031-04-26 到期", () => {
    const cert = new X509Certificate(SUPABASE_ROOT_CA);

    expect(cert.fingerprint256).toBe("80:70:25:AD:50:D4:ED:21:9D:2C:9C:7D:29:9C:00:4F:82:4E:B0:0C:F7:F6:5A:FE:F6:07:D0:7B:72:E6:CA:FA");
    expect(cert.subject).toContain("CN=Supabase Root 2021 CA");
    expect(cert.issuer).toBe(cert.subject);
    expect(cert.ca).toBe(true);
    expect(cert.validToDate.toISOString().slice(0, 10)).toBe("2031-04-26");
  });
});

describe("連資料庫的加密方式依主機決定", () => {
  it.each([
    ["localhost", "postgresql://postgres:postgres@localhost:5433/postgres"],
    ["127.0.0.1", "postgresql://postgres:postgres@127.0.0.1:5433/postgres"],
    ["::1", "postgresql://postgres:postgres@[::1]:5433/postgres"],
    ["大寫的 LOCALHOST", "postgresql://postgres@LOCALHOST:5433/postgres"],
  ])("本機（%s，PGlite 與 E2E）不加密", (_name, url) => {
    expect(databaseSsl(url)).toBe(false);
  });

  it.each([
    ["Transaction pooler", POOLER],
    ["Session pooler", POOLER.replace(":6543", ":5432")],
    ["Direct connection", DIRECT],
    ["大寫的主機名稱", DIRECT.replace("db.abcdefghijklmnop.supabase.co", "DB.ABCDEFGHIJKLMNOP.SUPABASE.CO")],
  ])("Supabase（%s）加密，只信任 Supabase 的根憑證並驗證", (_name, url) => {
    expect(databaseSsl(url)).toEqual(VERIFY_SUPABASE);
  });

  it.each([
    ["其他雲端的資料庫", "postgresql://app:pw@db.example.com:5432/app"],
    ["名稱裡有 localhost 的遠端主機", "postgresql://app:pw@localhost.example.com:5432/app"],
    ["只有後半像 Supabase", "postgresql://app:pw@notsupabase.co:5432/app"],
    ["Supabase 的網域接在別人的網域前面", "postgresql://app:pw@db.supabase.co.example.com:5432/app"],
    ["IP 位址", "postgresql://app:pw@10.0.0.5:5432/app"],
  ])("%s：加密並用系統的 CA 驗證（verify-full）", (_name, url) => {
    expect(databaseSsl(url)).toBe("verify-full");
  });

  it("主機照 postgres 套件的拆法：密碼裡沒編碼的 @ 與 # 不會讓遠端被當成本機", () => {
    expect(databaseSsl("postgresql://postgres:p@localhost@db.abcdefghijklmnop.supabase.co:5432/postgres")).toEqual(VERIFY_SUPABASE);
    expect(databaseSsl("postgresql://postgres:pw#@db.example.com:5432/postgres")).toBe("verify-full");
    expect(databaseSsl("postgresql://postgres:pw@localhost#@db.example.com:5432/postgres")).toBe("verify-full");
  });

  it("網址的 host 參數會蓋過主機（postgres 套件的規則）：照實際要連的主機判斷", () => {
    expect(databaseSsl("postgresql://postgres:pw@localhost:5432/postgres?host=db.example.com")).toBe("verify-full");
  });

  // postgres 套件的 sslmode=require 只加密不驗證憑證 選項的 ssl 要蓋過它
  it("網址帶 sslmode=require 時，交給 postgres 的設定照樣驗證憑證", () => {
    const url = `${POOLER}?sslmode=require`;
    const sql = postgres(url, { ssl: databaseSsl(url) });

    expect(databaseSsl(url)).toEqual(VERIFY_SUPABASE);
    expect(sql.options.ssl).toEqual(VERIFY_SUPABASE);
  });
});

describe("drizzle-kit 的連線設定", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("拆成主機、port、帳號、資料庫，密碼的百分比編碼解開，並帶上驗證 Supabase 憑證的 ssl", () => {
    const url = "postgresql://postgres.abcdefghijklmnop:p%40ss%23w%2Frd%3A%25@aws-0-ap-northeast-1.pooler.supabase.com:5432/postgres?sslmode=require";

    expect(drizzleCredentials(url)).toEqual({
      host: "aws-0-ap-northeast-1.pooler.supabase.com",
      port: 5432,
      user: "postgres.abcdefghijklmnop",
      password: "p@ss#w/rd:%",
      database: "postgres",
      ssl: VERIFY_SUPABASE,
    });
  });

  // drizzle-kit 檢查設定時帳號與密碼不能是空字串
  it("本機的連線字串沒有密碼：不帶密碼，也不加密", () => {
    expect(drizzleCredentials("postgresql://postgres@127.0.0.1:5433/postgres")).toEqual({
      host: "127.0.0.1",
      port: 5433,
      user: "postgres",
      database: "postgres",
      ssl: false,
    });
  });

  it("IPv6 的本機位址拿掉中括號", () => {
    expect(drizzleCredentials("postgresql://postgres:postgres@[::1]:5433/postgres")).toMatchObject({ host: "::1", port: 5433, ssl: false });
  });

  it("drizzle.config.ts 用拆開的寫法：網址的寫法 drizzle-kit 照 sslmode 連線、不驗證憑證", async () => {
    vi.stubEnv("DATABASE_URL", `${POOLER.replace(":6543", ":5432")}?sslmode=require`);
    // 設定檔在 src 外面 用網址載入
    const { default: config } = (await import(new URL("../../../../drizzle.config.ts", import.meta.url).href)) as { default: unknown };

    expect(config).toMatchObject({ dbCredentials: { host: "aws-0-ap-northeast-1.pooler.supabase.com", port: 5432, ssl: VERIFY_SUPABASE } });
    expect(config).not.toHaveProperty("dbCredentials.url");
  });
});
