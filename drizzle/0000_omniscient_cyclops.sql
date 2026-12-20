CREATE TABLE "activities" (
	"id" varchar(64) PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"status" varchar(16) NOT NULL,
	"name" varchar(160),
	"description" text NOT NULL,
	"clarification" jsonb,
	"developmental_zone" smallint NOT NULL,
	"ai_suggested_zone" smallint,
	"ai_explanation" text,
	"date" varchar(10) NOT NULL,
	"start_time" varchar(5) NOT NULL,
	"end_time" varchar(5) NOT NULL,
	"following_day" boolean DEFAULT false NOT NULL,
	"end_date" varchar(10) NOT NULL,
	"start_at" timestamp with time zone NOT NULL,
	"end_at" timestamp with time zone NOT NULL,
	"duration_minutes" integer DEFAULT 0 NOT NULL,
	"is_sleep" boolean DEFAULT false NOT NULL,
	"people_mode" varchar(16),
	"environment" jsonb NOT NULL,
	"cms1" jsonb NOT NULL,
	"cms2" jsonb NOT NULL,
	"cms3" varchar(16),
	"cms4" jsonb NOT NULL,
	"cms5" jsonb NOT NULL,
	"cms6" jsonb NOT NULL,
	"cms6_spectrum" smallint,
	"weighing_i" smallint,
	"weighing_m" smallint,
	"notes" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "activity_people" (
	"id" varchar(64) PRIMARY KEY NOT NULL,
	"activity_id" varchar(64) NOT NULL,
	"name_or_identifier" varchar(120) NOT NULL,
	"relationship" varchar(32) NOT NULL,
	"notes" text DEFAULT '' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "disability_profiles" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"mind_status" varchar(24),
	"mind_conditions" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"mind_other_text" text DEFAULT '' NOT NULL,
	"encrypted_mind_description" text DEFAULT '' NOT NULL,
	"body_status" varchar(24),
	"body_conditions" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"body_other_text" text DEFAULT '' NOT NULL,
	"encrypted_body_description" text DEFAULT '' NOT NULL,
	"brain_status" varchar(24),
	"brain_conditions" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"brain_other_text" text DEFAULT '' NOT NULL,
	"encrypted_brain_description" text DEFAULT '' NOT NULL,
	"skipped" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "email_otps" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"purpose" varchar(32) NOT NULL,
	"code_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"consumed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "face_bank_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"emotion" varchar(16) NOT NULL,
	"face_type" varchar(16) NOT NULL,
	"face_value" text NOT NULL,
	"object_key" text,
	"initial_rating" smallint,
	"confirmed" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "gender_profiles" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"slider_position" smallint,
	"confirmed_identity" varchar(48),
	"encrypted_self_description" text DEFAULT '' NOT NULL,
	"confirmed" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "oauth_identities" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"provider" varchar(32) NOT NULL,
	"provider_user_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "refresh_tokens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "refresh_tokens_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "user_profiles" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"first_name" varchar(100) DEFAULT '' NOT NULL,
	"last_name" varchar(100) DEFAULT '' NOT NULL,
	"phone" varchar(40) DEFAULT '' NOT NULL,
	"country_code" varchar(12) DEFAULT '+1' NOT NULL,
	"date_of_birth" varchar(20) DEFAULT '' NOT NULL,
	"language" varchar(16) DEFAULT 'english' NOT NULL,
	"theme" varchar(16) DEFAULT 'emerald' NOT NULL,
	"avatar_object_key" text,
	"profile_completed_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" varchar(320) NOT NULL,
	"password_hash" text,
	"email_verified_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
ALTER TABLE "activities" ADD CONSTRAINT "activities_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "activity_people" ADD CONSTRAINT "activity_people_activity_id_activities_id_fk" FOREIGN KEY ("activity_id") REFERENCES "public"."activities"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "disability_profiles" ADD CONSTRAINT "disability_profiles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_otps" ADD CONSTRAINT "email_otps_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "face_bank_entries" ADD CONSTRAINT "face_bank_entries_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gender_profiles" ADD CONSTRAINT "gender_profiles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "oauth_identities" ADD CONSTRAINT "oauth_identities_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "refresh_tokens" ADD CONSTRAINT "refresh_tokens_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_profiles" ADD CONSTRAINT "user_profiles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "activities_user_start_idx" ON "activities" USING btree ("user_id","start_at","is_sleep");--> statement-breakpoint
CREATE INDEX "activities_user_date_idx" ON "activities" USING btree ("user_id","date","is_sleep");--> statement-breakpoint
CREATE INDEX "activity_people_activity_idx" ON "activity_people" USING btree ("activity_id");--> statement-breakpoint
CREATE INDEX "email_otps_user_purpose_idx" ON "email_otps" USING btree ("user_id","purpose");--> statement-breakpoint
CREATE UNIQUE INDEX "face_bank_user_emotion_uidx" ON "face_bank_entries" USING btree ("user_id","emotion");--> statement-breakpoint
CREATE UNIQUE INDEX "oauth_provider_user_uidx" ON "oauth_identities" USING btree ("provider","provider_user_id");--> statement-breakpoint
CREATE INDEX "refresh_tokens_user_idx" ON "refresh_tokens" USING btree ("user_id");