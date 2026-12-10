import { sql } from "drizzle-orm";
import { boolean, check, date, index, integer, pgTable, primaryKey, real, smallint, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { coreUsers } from "@/core/db/schema";
import { CARD_ID_MAX_LENGTH, DAILY_NEW_OPTIONS } from "../lib/rules";
import { MIN_EASE } from "../lib/srs";

// 都是依使用者的表 刪除帳號時一起刪 詞庫與課程是靜態檔 不放資料庫

/** 每人每張學過的卡一列 card_id 是詞庫的穩定 id 沒學過的卡沒有列 */
export const koreanCards = pgTable(
  "korean_cards",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => coreUsers.id, { onDelete: "cascade" }),
    cardId: text("card_id").notNull(),
    // 0 學習中 1 複習 2 重新學習
    state: smallint("state").notNull(),
    step: smallint("step").notNull().default(0),
    intervalDays: real("interval_days").notNull().default(0),
    // 熟練度 × 1000
    ease: smallint("ease").notNull().default(2500),
    reps: integer("reps").notNull().default(0),
    lapses: integer("lapses").notNull().default(0),
    dueAt: timestamp("due_at", { withTimezone: true }).notNull(),
    // 瀏覽器記下的作答時間 不晚於它的作答是重送或另一台裝置晚送的
    lastReviewedAt: timestamp("last_reviewed_at", { withTimezone: true }).notNull(),
    // 使用者在單字庫頁標了已經會了 不排進新單字與複習
    known: boolean("known").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // 開頭是 user_id 刪除帳號的連帶刪除也用得到
    primaryKey({ columns: [t.userId, t.cardId] }),
    // 今天要複習幾張
    index("korean_cards_user_due_idx").on(t.userId, t.dueAt),
    check("korean_cards_card_id_length", sql`char_length(${t.cardId}) <= ${sql.raw(String(CARD_ID_MAX_LENGTH))}`),
    check("korean_cards_state", sql`${t.state} in (0, 1, 2)`),
    check("korean_cards_ease", sql`${t.ease} >= ${sql.raw(String(MIN_EASE))}`),
  ],
).enableRLS();

/** 課 字母與跟讀的進度 每人每項一列 第二階段起才寫入 */
export const koreanProgress = pgTable(
  "korean_progress",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => coreUsers.id, { onDelete: "cascade" }),
    itemId: text("item_id").notNull(),
    bestScore: smallint("best_score").notNull(),
    attempts: integer("attempts").notNull().default(1),
    // 第一次及格的時間
    completedAt: timestamp("completed_at", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.itemId] }),
    check("korean_progress_item_id_length", sql`char_length(${t.itemId}) <= 60`),
    check("korean_progress_score", sql`${t.bestScore} between 0 and 100`),
  ],
).enableRLS();

/** 每人一列 第一次存檔或改設定時才建 連續天數顯示時在快取外面用今天判斷 */
export const koreanSettings = pgTable(
  "korean_settings",
  {
    userId: uuid("user_id")
      .primaryKey()
      .references(() => coreUsers.id, { onDelete: "cascade" }),
    dailyNew: smallint("daily_new").notNull().default(10),
    streakDays: integer("streak_days").notNull().default(0),
    bestStreak: integer("best_streak").notNull().default(0),
    // 台北日期
    lastStudyOn: date("last_study_on", { mode: "string" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [check("korean_settings_daily_new", sql`${t.dailyNew} in (${sql.raw(DAILY_NEW_OPTIONS.join(", "))})`)],
).enableRLS();

/** 每人每天一列 留 400 天 同步時順便刪自己更早的 */
export const koreanDays = pgTable(
  "korean_days",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => coreUsers.id, { onDelete: "cascade" }),
    // 台北日期
    day: date("day", { mode: "string" }).notNull(),
    reviews: integer("reviews").notNull().default(0),
    newCards: integer("new_cards").notNull().default(0),
    lessons: integer("lessons").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.userId, t.day] })],
).enableRLS();
