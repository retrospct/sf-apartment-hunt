CREATE TABLE "call_entries" (
	"id" serial PRIMARY KEY NOT NULL,
	"call_id" integer NOT NULL,
	"listing_id" text,
	"matched_by" text,
	"position" integer NOT NULL,
	"address" text,
	"unit" text,
	"rent" text,
	"beds" text,
	"status" text,
	"note" text,
	"pinned" text,
	"matterport" text,
	"url" text,
	"listing_label" text,
	"raw" jsonb DEFAULT '{}'::jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "calls" (
	"id" serial PRIMARY KEY NOT NULL,
	"key" text NOT NULL,
	"position" integer,
	"call_label" text,
	"who" text NOT NULL,
	"phone" text,
	"tel" text,
	"done" boolean DEFAULT false NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "calls_key_unique" UNIQUE("key")
);
--> statement-breakpoint
CREATE TABLE "imports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"filename" text NOT NULL,
	"status" text DEFAULT 'previewed' NOT NULL,
	"raw_csv" text NOT NULL,
	"plan_fingerprint" text NOT NULL,
	"summary" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"committed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "listing_changes" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"listing_id" text NOT NULL,
	"import_id" uuid,
	"source" text NOT NULL,
	"field" text NOT NULL,
	"old_value" text,
	"new_value" text,
	"changed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "listing_identities" (
	"kind" text NOT NULL,
	"value" text NOT NULL,
	"listing_id" text NOT NULL,
	CONSTRAINT "listing_identities_kind_value_pk" PRIMARY KEY("kind","value")
);
--> statement-breakpoint
CREATE TABLE "listings" (
	"id" text PRIMARY KEY NOT NULL,
	"title" text,
	"neighborhood" text,
	"rent" integer,
	"beds" text,
	"baths" double precision,
	"sqft" integer,
	"available" text,
	"url" text,
	"source" text,
	"contact" text,
	"dishwasher" text,
	"dogs" text,
	"whole_unit" text,
	"wd" text,
	"parking" text,
	"dog_rule" text,
	"highlights" text,
	"flag" text,
	"status" text,
	"tour_at" timestamp with time zone,
	"next_action" text,
	"notes" text,
	"photos" text,
	"thumb" text,
	"gallery" text,
	"photo_link" text,
	"posted" date,
	"pinned" boolean,
	"pinned_at" timestamp with time zone,
	"rating" smallint,
	"replied" text,
	"replied_at" timestamp with time zone,
	"status_at" timestamp with time zone,
	"extra" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"source_updated_at" timestamp with time zone,
	"removed_at" timestamp with time zone,
	"removed_reason" text
);
--> statement-breakpoint
CREATE TABLE "settings" (
	"key" text PRIMARY KEY NOT NULL,
	"value" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "statuses" (
	"id" text PRIMARY KEY NOT NULL,
	"label" text NOT NULL,
	"position" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tasks" (
	"id" serial PRIMARY KEY NOT NULL,
	"text" text NOT NULL,
	"due" date,
	"done" boolean DEFAULT false NOT NULL,
	"listing_id" text,
	"position" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "call_entries" ADD CONSTRAINT "call_entries_call_id_calls_id_fk" FOREIGN KEY ("call_id") REFERENCES "public"."calls"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "call_entries" ADD CONSTRAINT "call_entries_listing_id_listings_id_fk" FOREIGN KEY ("listing_id") REFERENCES "public"."listings"("id") ON DELETE set null ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "listing_changes" ADD CONSTRAINT "listing_changes_listing_id_listings_id_fk" FOREIGN KEY ("listing_id") REFERENCES "public"."listings"("id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "listing_changes" ADD CONSTRAINT "listing_changes_import_id_imports_id_fk" FOREIGN KEY ("import_id") REFERENCES "public"."imports"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "listing_identities" ADD CONSTRAINT "listing_identities_listing_id_listings_id_fk" FOREIGN KEY ("listing_id") REFERENCES "public"."listings"("id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_listing_id_listings_id_fk" FOREIGN KEY ("listing_id") REFERENCES "public"."listings"("id") ON DELETE set null ON UPDATE cascade;--> statement-breakpoint
CREATE INDEX "call_entries_call_idx" ON "call_entries" USING btree ("call_id");--> statement-breakpoint
CREATE INDEX "call_entries_listing_idx" ON "call_entries" USING btree ("listing_id");--> statement-breakpoint
CREATE INDEX "listing_changes_listing_idx" ON "listing_changes" USING btree ("listing_id","changed_at");--> statement-breakpoint
CREATE INDEX "listing_identities_listing_idx" ON "listing_identities" USING btree ("listing_id");