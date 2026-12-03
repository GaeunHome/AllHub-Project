SET LOCAL lock_timeout = '5s';
--> statement-breakpoint
CREATE TABLE "korean_cards" (
	"user_id" uuid NOT NULL,
	"card_id" text NOT NULL,
	"state" smallint NOT NULL,
	"step" smallint DEFAULT 0 NOT NULL,
	"interval_days" real DEFAULT 0 NOT NULL,
	"ease" smallint DEFAULT 2500 NOT NULL,
	"reps" integer DEFAULT 0 NOT NULL,
	"lapses" integer DEFAULT 0 NOT NULL,
	"due_at" timestamp with time zone NOT NULL,
	"last_reviewed_at" timestamp with time zone NOT NULL,
	"known" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "korean_cards_user_id_card_id_pk" PRIMARY KEY("user_id","card_id"),
	CONSTRAINT "korean_cards_card_id_length" CHECK (char_length("korean_cards"."card_id") <= 40),
	CONSTRAINT "korean_cards_state" CHECK ("korean_cards"."state" in (0, 1, 2)),
	CONSTRAINT "korean_cards_ease" CHECK ("korean_cards"."ease" >= 1300)
);
--> statement-breakpoint
ALTER TABLE "korean_cards" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "korean_days" (
	"user_id" uuid NOT NULL,
	"day" date NOT NULL,
	"reviews" integer DEFAULT 0 NOT NULL,
	"new_cards" integer DEFAULT 0 NOT NULL,
	"lessons" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "korean_days_user_id_day_pk" PRIMARY KEY("user_id","day")
);
--> statement-breakpoint
ALTER TABLE "korean_days" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "korean_progress" (
	"user_id" uuid NOT NULL,
	"item_id" text NOT NULL,
	"best_score" smallint NOT NULL,
	"attempts" integer DEFAULT 1 NOT NULL,
	"completed_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "korean_progress_user_id_item_id_pk" PRIMARY KEY("user_id","item_id"),
	CONSTRAINT "korean_progress_item_id_length" CHECK (char_length("korean_progress"."item_id") <= 60),
	CONSTRAINT "korean_progress_score" CHECK ("korean_progress"."best_score" between 0 and 100)
);
--> statement-breakpoint
ALTER TABLE "korean_progress" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "korean_settings" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"daily_new" smallint DEFAULT 10 NOT NULL,
	"streak_days" integer DEFAULT 0 NOT NULL,
	"best_streak" integer DEFAULT 0 NOT NULL,
	"last_study_on" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "korean_settings_daily_new" CHECK ("korean_settings"."daily_new" in (5, 10, 15))
);
--> statement-breakpoint
ALTER TABLE "korean_settings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "korean_cards" ADD CONSTRAINT "korean_cards_user_id_core_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."core_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "korean_days" ADD CONSTRAINT "korean_days_user_id_core_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."core_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "korean_progress" ADD CONSTRAINT "korean_progress_user_id_core_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."core_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "korean_settings" ADD CONSTRAINT "korean_settings_user_id_core_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."core_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "korean_cards_user_due_idx" ON "korean_cards" USING btree ("user_id","due_at");