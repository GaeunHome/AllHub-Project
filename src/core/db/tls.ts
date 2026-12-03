import { SUPABASE_ROOT_CA } from "./supabase-ca.ts";

// 網站 account CLI 與 drizzle.config.ts 共用 CLI 用純 node 直接載入
// 只能 import node 內建模組與帶 .ts 副檔名的相對路徑

/** 給 postgres 的 ssl 選項 會蓋過網址的 sslmode */
export type DatabaseSsl = false | "verify-full" | { ca: string; rejectUnauthorized: true };

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);
const SUPABASE_DOMAINS = [".supabase.com", ".supabase.co"];

type ConnectionParts = { host: string; port?: number; user: string; password: string; database: string };

const decode = (text: string) => {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
};

/** 照 postgres 套件拆連線字串的方式 判斷加密的主機才會是實際連上的那一台 */
function splitDatabaseUrl(url: string): ConnectionParts {
  const rest = url.slice(url.indexOf("://") + 3);
  const end = rest.search(/[/?]/);
  const authority = end === -1 ? rest : rest.slice(0, end);
  const at = authority.lastIndexOf("@");
  const userinfo = at === -1 ? "" : authority.slice(0, at);
  const colon = userinfo.indexOf(":");
  const tail = new URL(`postgres://x${end === -1 ? "" : rest.slice(end)}`);
  const target = authority.slice(at + 1);
  const [, host = target, port] = /^\[([^\]]*)\](?::(\d*))?$/.exec(target) ?? /^([^:]*)(?::(\d*))?$/.exec(target) ?? [];
  const queryPort = tail.searchParams.get("port") ?? port;
  return {
    host: tail.searchParams.get("host") ?? decode(host),
    ...(queryPort ? { port: Number(queryPort) } : {}),
    user: decode(colon === -1 ? userinfo : userinfo.slice(0, colon)),
    password: colon === -1 ? "" : decode(userinfo.slice(colon + 1)),
    database: decode(tail.pathname).slice(1),
  };
}

/** 本機不加密 Supabase 只信任它的根憑證 其他主機用系統的 CA 驗證 */
export function databaseSsl(url: string): DatabaseSsl {
  const host = splitDatabaseUrl(url).host.toLowerCase();
  if (LOCAL_HOSTS.has(host)) return false;
  if (SUPABASE_DOMAINS.some((domain) => host.endsWith(domain))) return { ca: SUPABASE_ROOT_CA, rejectUnauthorized: true };
  return "verify-full";
}

/** drizzle-kit 只有拆開的寫法能帶 ssl 網址的寫法照 sslmode 連線不驗證憑證 */
export function drizzleCredentials(url: string) {
  const { host, port, user, password, database } = splitDatabaseUrl(url);
  // drizzle-kit 不收空字串的帳號與密碼 本機 PGlite 的連線字串常常沒有密碼
  return { host, ...(port ? { port } : {}), ...(user ? { user } : {}), ...(password ? { password } : {}), database, ssl: databaseSsl(url) };
}
