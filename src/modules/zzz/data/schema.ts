import { boolean, index, integer, pgTable, serial, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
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
    /** null 表示用預設值 也就是上限減 20 */
    batteryAlertThreshold: integer("battery_alert_threshold"),
    /** 有值代表這一輪快滿已經通知過 降回門檻以下時清空 */
    lastBatteryAlertAt: timestamp("last_battery_alert_at", { withTimezone: true }),
    cookieInvalid: boolean("cookie_invalid").notNull().default(false),
    /** 每天自動兌換社群整理的新兌換碼 使用者在兌換碼那一塊打開 */
    autoRedeem: boolean("auto_redeem").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("zzz_accounts_user_id_idx").on(t.userId)],
).enableRLS();

/**
 * 自動兌換試過的兌換碼 每個遊戲帳號一碼一列 試過的不再送出
 * 兌換碼是社群公開的 跟著帳號刪除
 */
export const zzzRedeemCodes = pgTable(
  "zzz_redeem_codes",
  {
    id: serial("id").primaryKey(),
    accountId: integer("account_id")
      .notNull()
      .references(() => zzzAccounts.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    /** 只記答案不會變的 success already expired 或 invalid 見 lib/redeem.ts */
    result: text("result").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("zzz_redeem_codes_account_code").on(t.accountId, t.code)],
).enableRLS();

export type ZzzAccount = typeof zzzAccounts.$inferSelect;
