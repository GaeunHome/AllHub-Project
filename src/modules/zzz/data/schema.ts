import { boolean, index, integer, pgTable, serial, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { coreUsers } from "@/core/db/schema";

/**
 * 一個遊戲角色一列 同一個 HoYoLAB 帳號的角色各一列 cookie 相同
 * UID 全站唯一 被別人連結的 UID 不能再連結
 */
export const zzzAccounts = pgTable(
  "zzz_accounts",
  {
    id: serial("id").primaryKey(),
    /** 擁有者 刪除帳號時一起刪 */
    userId: uuid("user_id")
      .notNull()
      .references(() => coreUsers.id, { onDelete: "cascade" }),
    ltuid: text("ltuid").notNull(),
    /** 帳號密碼登入時拿到的 stoken 也在這裡 一起加密 */
    cookieEncrypted: text("cookie_encrypted").notNull(),
    uid: text("uid").notNull().unique(),
    nickname: text("nickname"),
    region: text("region").notNull(),
    level: integer("level"),
    cookieInvalid: boolean("cookie_invalid").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("zzz_accounts_user_id_idx").on(t.userId)],
).enableRLS();

export type ZzzAccount = typeof zzzAccounts.$inferSelect;
