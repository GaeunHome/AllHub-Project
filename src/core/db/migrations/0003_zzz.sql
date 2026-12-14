SET LOCAL lock_timeout = '5s';
--> statement-breakpoint
CREATE TABLE "zzz_accounts" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"ltuid" text NOT NULL,
	"cookie_encrypted" text NOT NULL,
	"uid" text NOT NULL,
	"nickname" text,
	"region" text NOT NULL,
	"level" integer,
	"battery_alert_threshold" integer,
	"last_battery_alert_at" timestamp with time zone,
	"cookie_invalid" boolean DEFAULT false NOT NULL,
	"auto_redeem" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "zzz_accounts_uid_unique" UNIQUE("uid")
);
--> statement-breakpoint
ALTER TABLE "zzz_accounts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "zzz_redeem_codes" (
	"id" serial PRIMARY KEY NOT NULL,
	"account_id" integer NOT NULL,
	"code" text NOT NULL,
	"result" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "zzz_redeem_codes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "zzz_accounts" ADD CONSTRAINT "zzz_accounts_user_id_core_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."core_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "zzz_redeem_codes" ADD CONSTRAINT "zzz_redeem_codes_account_id_zzz_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."zzz_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "zzz_accounts_user_id_idx" ON "zzz_accounts" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "zzz_redeem_codes_account_code" ON "zzz_redeem_codes" USING btree ("account_id","code");