SET LOCAL lock_timeout = '5s';
--> statement-breakpoint
UPDATE "savings_transactions" AS "t" SET "note" = EXTRACT(MONTH FROM COALESCE((SELECT "b"."statement_date" FROM "savings_card_bills" AS "b" WHERE "b"."id" = "t"."card_bill_id"), "t"."date"))::integer || ' 月刷卡差額' WHERE "t"."kind" = 'expense' AND "t"."note" = '未記錄的刷卡（帳單差額）';
