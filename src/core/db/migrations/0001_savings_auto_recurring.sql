SET LOCAL lock_timeout = '5s';
--> statement-breakpoint
-- 一般的固定收支改成到期自動記 薪水與定期定額照舊要確認
-- 游標推到今天以前最後一個到期的期別 逾期沒處理的當成略過 排程才不會照預計金額補記一堆
-- 期別與日期照 lib/recurring.ts 假日照 lib/holidays.ts 的 2026 2027 年 其他年份只看週末
UPDATE "savings_recurring" AS "rule"
SET
  "mode" = 'auto',
  "last_posted_month" = greatest("rule"."last_posted_month", (
    SELECT max("period"."month")::date
    FROM generate_series(
      coalesce("rule"."start_month"::timestamp, date_trunc('month', "rule"."created_at" AT TIME ZONE 'Asia/Taipei')),
      date_trunc('month', now() AT TIME ZONE 'Asia/Taipei') + interval '1 month',
      make_interval(months => "rule"."interval_months")
    ) AS "period"("month")
    CROSS JOIN LATERAL (
      SELECT "period"."month"::date + least("rule"."day_of_month", extract(day FROM "period"."month" + interval '1 month' - interval '1 day')::int) - 1 AS "day"
    ) AS "scheduled"
    CROSS JOIN LATERAL (
      SELECT CASE "rule"."holiday_rule"
        WHEN 'before' THEN (
          SELECT max("candidate"."day")::date
          FROM generate_series("scheduled"."day" - interval '20 days', "scheduled"."day"::timestamp, interval '1 day') AS "candidate"("day")
          WHERE extract(isodow FROM "candidate"."day") < 6 AND "candidate"."day"::date NOT IN (
            '2026-01-01', '2026-02-16', '2026-02-17', '2026-02-18', '2026-02-19', '2026-02-20', '2026-02-27', '2026-04-03', '2026-04-06', '2026-05-01', '2026-06-19', '2026-09-25', '2026-09-28', '2026-10-09', '2026-10-26', '2026-12-25',
            '2027-01-01', '2027-02-04', '2027-02-05', '2027-02-08', '2027-02-09', '2027-02-10', '2027-03-01', '2027-04-05', '2027-04-06', '2027-04-30', '2027-06-09', '2027-09-15', '2027-09-28', '2027-10-11', '2027-10-25', '2027-12-24', '2027-12-31'
          )
        )
        WHEN 'after' THEN (
          SELECT min("candidate"."day")::date
          FROM generate_series("scheduled"."day"::timestamp, "scheduled"."day" + interval '20 days', interval '1 day') AS "candidate"("day")
          WHERE extract(isodow FROM "candidate"."day") < 6 AND "candidate"."day"::date NOT IN (
            '2026-01-01', '2026-02-16', '2026-02-17', '2026-02-18', '2026-02-19', '2026-02-20', '2026-02-27', '2026-04-03', '2026-04-06', '2026-05-01', '2026-06-19', '2026-09-25', '2026-09-28', '2026-10-09', '2026-10-26', '2026-12-25',
            '2027-01-01', '2027-02-04', '2027-02-05', '2027-02-08', '2027-02-09', '2027-02-10', '2027-03-01', '2027-04-05', '2027-04-06', '2027-04-30', '2027-06-09', '2027-09-15', '2027-09-28', '2027-10-11', '2027-10-25', '2027-12-24', '2027-12-31'
          )
        )
        ELSE "scheduled"."day"
      END AS "day"
    ) AS "due"
    WHERE "due"."day" < (now() AT TIME ZONE 'Asia/Taipei')::date
      AND "due"."day" >= ("rule"."created_at" AT TIME ZONE 'Asia/Taipei')::date
  ))
WHERE "rule"."mode" = 'confirm' AND "rule"."holding_id" IS NULL AND NOT "rule"."allocate";
