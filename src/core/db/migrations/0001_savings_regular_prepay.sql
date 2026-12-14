SET LOCAL lock_timeout = '5s';
--> statement-breakpoint
ALTER TABLE "savings_transactions" DROP CONSTRAINT "savings_transactions_settle_date";--> statement-breakpoint
ALTER TABLE "savings_transactions" ADD COLUMN "refund_of_id" integer;--> statement-breakpoint
ALTER TABLE "savings_transactions" ADD CONSTRAINT "savings_transactions_refund_of_id_savings_transactions_id_fk" FOREIGN KEY ("refund_of_id") REFERENCES "public"."savings_transactions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "savings_transactions_refund_of_id_idx" ON "savings_transactions" USING btree ("refund_of_id");--> statement-breakpoint
ALTER TABLE "savings_transactions" ADD CONSTRAINT "savings_transactions_refund_of" CHECK ("savings_transactions"."refund_of_id" is null or ("savings_transactions"."kind" = 'transfer' and "savings_transactions"."shares" is null and "savings_transactions"."settle_date" is not null));--> statement-breakpoint
ALTER TABLE "savings_transactions" ADD CONSTRAINT "savings_transactions_settle_date" CHECK ("savings_transactions"."settle_date" is null or "savings_transactions"."shares" is not null or "savings_transactions"."refund_of_id" is not null);--> statement-breakpoint
UPDATE "savings_recurring" SET "holiday_rule" = 'after' WHERE "holding_id" IS NOT NULL AND "holiday_rule" <> 'after';
