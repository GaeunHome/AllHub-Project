SET LOCAL lock_timeout = '5s';
--> statement-breakpoint
ALTER TABLE "savings_transactions" ADD COLUMN "settle_date" date;--> statement-breakpoint
ALTER TABLE "savings_transactions" ADD CONSTRAINT "savings_transactions_settle_date" CHECK ("savings_transactions"."settle_date" is null or ("savings_transactions"."shares" is not null and "savings_transactions"."settle_date" >= "savings_transactions"."date"));