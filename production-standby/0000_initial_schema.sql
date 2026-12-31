CREATE TABLE "agent_assignments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"polling_unit_id" text NOT NULL,
	"election_id" text NOT NULL,
	"status" text DEFAULT 'active' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "aggregation_snapshots" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"election_id" text NOT NULL,
	"level" text NOT NULL,
	"area_id" text NOT NULL,
	"data" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"included_submissions" integer DEFAULT 0 NOT NULL,
	"generated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"note" text
);
--> statement-breakpoint
CREATE TABLE "audit_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"actor" text NOT NULL,
	"action" text NOT NULL,
	"entity_type" text NOT NULL,
	"entity_id" text NOT NULL,
	"detail" text NOT NULL,
	"hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "candidates" (
	"id" text PRIMARY KEY NOT NULL,
	"election_id" text NOT NULL,
	"party_id" text NOT NULL,
	"name" text NOT NULL,
	"position" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "correction_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"correction_id" uuid NOT NULL,
	"submission_id" uuid,
	"event_type" text NOT NULL,
	"actor_id" uuid,
	"actor_name" text NOT NULL,
	"reviewer_id" uuid,
	"reviewer_name" text,
	"reason" text NOT NULL,
	"evidence" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"from_status" text,
	"to_status" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "correction_records" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"reference" text NOT NULL,
	"client_id" text NOT NULL,
	"request_hash" text NOT NULL,
	"original_submission_id" uuid NOT NULL,
	"previous_submission_id" uuid NOT NULL,
	"submission_id" uuid,
	"kind" text DEFAULT 'correction' NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"reason" text NOT NULL,
	"evidence" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"actor_id" uuid NOT NULL,
	"actor_name" text NOT NULL,
	"reviewer_id" uuid,
	"reviewer_name" text,
	"decision" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"reviewed_at" timestamp with time zone,
	"superseded_by_correction_id" uuid,
	"superseded_at" timestamp with time zone,
	CONSTRAINT "correction_records_reference_unique" UNIQUE("reference"),
	CONSTRAINT "correction_records_client_id_unique" UNIQUE("client_id")
);
--> statement-breakpoint
CREATE TABLE "elections" (
	"id" text PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"type" text NOT NULL,
	"election_date" text NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"is_active" boolean DEFAULT false NOT NULL,
	"description" text
);
--> statement-breakpoint
CREATE TABLE "generated_reports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" text NOT NULL,
	"category" text NOT NULL,
	"format" text NOT NULL,
	"scope" text NOT NULL,
	"generated_by" text NOT NULL,
	"row_count" integer DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'ready' NOT NULL,
	"generated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "gps_observations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"submission_id" uuid,
	"latitude" double precision,
	"longitude" double precision,
	"accuracy_m" double precision,
	"distance_m" double precision,
	"permission_status" text DEFAULT 'granted' NOT NULL,
	"verification_status" text DEFAULT 'within_boundary' NOT NULL,
	"device_id" text,
	"observed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "incident_reports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"reference" text NOT NULL,
	"client_id" text,
	"election_id" text,
	"polling_unit_id" text,
	"agent_id" uuid,
	"category" text NOT NULL,
	"severity" text DEFAULT 'medium' NOT NULL,
	"description" text NOT NULL,
	"status" text DEFAULT 'reported' NOT NULL,
	"location_shared" boolean DEFAULT false NOT NULL,
	"latitude" double precision,
	"longitude" double precision,
	"assigned_officer" text,
	"occurred_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"resolved_at" timestamp with time zone,
	CONSTRAINT "incident_reports_reference_unique" UNIQUE("reference")
);
--> statement-breakpoint
CREATE TABLE "incident_updates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"incident_id" uuid NOT NULL,
	"actor" text NOT NULL,
	"status" text NOT NULL,
	"note" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "lgas" (
	"id" text PRIMARY KEY NOT NULL,
	"state_id" text NOT NULL,
	"name" text NOT NULL,
	"code" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "mobile_credentials" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"password_hash" text NOT NULL,
	"mfa_secret_enc" text NOT NULL,
	"failed_attempts" integer DEFAULT 0 NOT NULL,
	"last_totp_step" integer DEFAULT -1 NOT NULL,
	"locked_until" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "mobile_sessions" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"revoked_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "notifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"channel" text DEFAULT 'in_app' NOT NULL,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"category" text DEFAULT 'system' NOT NULL,
	"recipient" text DEFAULT 'all' NOT NULL,
	"is_read" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ocr_extractions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"document_id" uuid,
	"submission_id" uuid NOT NULL,
	"engine" text DEFAULT 'Hybrid OCR + Vision' NOT NULL,
	"confidence" double precision DEFAULT 0 NOT NULL,
	"extracted_data" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"status" text DEFAULT 'completed' NOT NULL,
	"processed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "parties" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"abbreviation" text NOT NULL,
	"color" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "polling_units" (
	"id" text PRIMARY KEY NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"state_id" text NOT NULL,
	"lga_id" text NOT NULL,
	"ward_id" text NOT NULL,
	"address" text,
	"registered_voters" integer DEFAULT 0 NOT NULL,
	"latitude" double precision NOT NULL,
	"longitude" double precision NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	CONSTRAINT "polling_units_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "result_documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"submission_id" uuid NOT NULL,
	"file_name" text NOT NULL,
	"mime_type" text NOT NULL,
	"file_size" integer DEFAULT 0 NOT NULL,
	"quality" text DEFAULT 'good' NOT NULL,
	"template_id" text DEFAULT 'EC8A' NOT NULL,
	"storage_path" text NOT NULL,
	"uploaded_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "result_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"submission_id" uuid NOT NULL,
	"party_id" text NOT NULL,
	"votes" integer DEFAULT 0 NOT NULL,
	"extracted_votes" integer,
	"confidence" double precision
);
--> statement-breakpoint
CREATE TABLE "result_submissions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"reference" text NOT NULL,
	"election_id" text NOT NULL,
	"polling_unit_id" text NOT NULL,
	"agent_id" uuid,
	"status" text DEFAULT 'received' NOT NULL,
	"accreditation" integer DEFAULT 0 NOT NULL,
	"total_valid_votes" integer DEFAULT 0 NOT NULL,
	"rejected_votes" integer DEFAULT 0 NOT NULL,
	"total_votes_cast" integer DEFAULT 0 NOT NULL,
	"observations" text,
	"source" text DEFAULT 'mobile' NOT NULL,
	"sync_status" text DEFAULT 'synced' NOT NULL,
	"client_id" text,
	"correction_of_id" uuid,
	"superseded_by_id" uuid,
	"superseded_at" timestamp with time zone,
	"document_attached" boolean DEFAULT false NOT NULL,
	"submitted_at" timestamp with time zone NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "result_submissions_reference_unique" UNIQUE("reference")
);
--> statement-breakpoint
CREATE TABLE "roles" (
	"id" text PRIMARY KEY NOT NULL,
	"label" text NOT NULL,
	"description" text NOT NULL,
	"scope" text NOT NULL,
	"permissions" jsonb DEFAULT '[]'::jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "settings" (
	"key" text PRIMARY KEY NOT NULL,
	"label" text NOT NULL,
	"value" jsonb NOT NULL,
	"category" text DEFAULT 'general' NOT NULL,
	"description" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "states" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"code" text NOT NULL,
	"region" text,
	"latitude" double precision,
	"longitude" double precision
);
--> statement-breakpoint
CREATE TABLE "sync_queue" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"client_id" text NOT NULL,
	"payload" jsonb NOT NULL,
	"status" text DEFAULT 'synced' NOT NULL,
	"attempts" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"synced_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sync_queue_client_id_unique" UNIQUE("client_id")
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"phone" text,
	"role_id" text DEFAULT 'field_agent' NOT NULL,
	"state_id" text,
	"lga_id" text,
	"ward_id" text,
	"status" text DEFAULT 'active' NOT NULL,
	"mfa_enabled" boolean DEFAULT false NOT NULL,
	"device_id" text,
	"last_login" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "verification_records" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"submission_id" uuid NOT NULL,
	"officer_id" uuid,
	"officer_name" text NOT NULL,
	"decision" text NOT NULL,
	"reason" text,
	"previous_status" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "wards" (
	"id" text PRIMARY KEY NOT NULL,
	"lga_id" text NOT NULL,
	"name" text NOT NULL,
	"code" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "mobile_credentials" ADD CONSTRAINT "mobile_credentials_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mobile_sessions" ADD CONSTRAINT "mobile_sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "assignment_user_idx" ON "agent_assignments" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "correction_event_correction_idx" ON "correction_events" USING btree ("correction_id");--> statement-breakpoint
CREATE INDEX "correction_event_submission_idx" ON "correction_events" USING btree ("submission_id");--> statement-breakpoint
CREATE INDEX "correction_event_created_idx" ON "correction_events" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "correction_original_idx" ON "correction_records" USING btree ("original_submission_id");--> statement-breakpoint
CREATE INDEX "correction_previous_idx" ON "correction_records" USING btree ("previous_submission_id");--> statement-breakpoint
CREATE INDEX "correction_submission_idx" ON "correction_records" USING btree ("submission_id");--> statement-breakpoint
CREATE INDEX "correction_status_idx" ON "correction_records" USING btree ("status");--> statement-breakpoint
CREATE INDEX "incident_status_idx" ON "incident_reports" USING btree ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "incident_reports_client_id_idx" ON "incident_reports" USING btree ("client_id");--> statement-breakpoint
CREATE INDEX "pu_ward_idx" ON "polling_units" USING btree ("ward_id");--> statement-breakpoint
CREATE INDEX "pu_lga_idx" ON "polling_units" USING btree ("lga_id");--> statement-breakpoint
CREATE INDEX "entry_sub_idx" ON "result_entries" USING btree ("submission_id");--> statement-breakpoint
CREATE INDEX "sub_pu_idx" ON "result_submissions" USING btree ("polling_unit_id");--> statement-breakpoint
CREATE INDEX "sub_status_idx" ON "result_submissions" USING btree ("status");--> statement-breakpoint
CREATE INDEX "sub_correction_idx" ON "result_submissions" USING btree ("correction_of_id");--> statement-breakpoint
CREATE INDEX "sub_superseded_idx" ON "result_submissions" USING btree ("superseded_by_id");--> statement-breakpoint
CREATE UNIQUE INDEX "sub_client_idx" ON "result_submissions" USING btree ("client_id");