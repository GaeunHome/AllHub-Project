SET LOCAL lock_timeout = '5s';
--> statement-breakpoint
CREATE TABLE "core_logs" (
	"id" serial PRIMARY KEY NOT NULL,
	"level" text NOT NULL,
	"scope" text NOT NULL,
	"message" text NOT NULL,
	"count" integer DEFAULT 1 NOT NULL,
	"first_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_at" timestamp with time zone DEFAULT now() NOT NULL,
	"merge_key" text NOT NULL,
	CONSTRAINT "core_logs_merge_key_unique" UNIQUE("merge_key"),
	CONSTRAINT "core_logs_level" CHECK ("core_logs"."level" in ('error', 'warn'))
);
--> statement-breakpoint
ALTER TABLE "core_logs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE INDEX "core_logs_last_at_idx" ON "core_logs" USING btree ("last_at");