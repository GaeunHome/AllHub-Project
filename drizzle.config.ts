import { config } from "dotenv";
import { defineConfig } from "drizzle-kit";
import { drizzleCredentials } from "./src/core/db/tls.ts";

config({ path: ".env.local" });
const url = process.env.DATABASE_URL;

// 資料表只放在這兩種檔案 表名用 core_ 或模組 id 開頭
export default defineConfig({
  schema: ["./src/core/db/schema.ts", "./src/modules/*/data/schema.ts"],
  out: "./src/core/db/migrations",
  dialect: "postgresql",
  // 拆開的寫法才能帶驗證憑證的 ssl db:generate 不連資料庫 沒有網址也要能載入
  dbCredentials: url ? drizzleCredentials(url) : { url: "" },
});
