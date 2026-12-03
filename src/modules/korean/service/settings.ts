import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/core/db";
import { koreanSettings } from "../data/schema";
import { DAILY_NEW_OPTIONS, parseDailyNew, type DailyNew } from "../lib/rules";
import { KoreanUserError } from "./errors";

/** 第一次改設定時才建列 userId 一律是登入者 */
export async function setDailyNew(userId: string, value: string | null): Promise<DailyNew> {
  const dailyNew = parseDailyNew(value);
  if (dailyNew === null) throw new KoreanUserError(`每日新單字只能選 ${DAILY_NEW_OPTIONS.join("、")} 個`);
  await db()
    .insert(koreanSettings)
    .values({ userId, dailyNew })
    .onConflictDoUpdate({ target: koreanSettings.userId, set: { dailyNew, updatedAt: sql`now()` } });
  return dailyNew;
}
