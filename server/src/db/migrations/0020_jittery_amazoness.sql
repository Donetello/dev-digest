CREATE TABLE "eval_case_results" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"run_id" uuid NOT NULL,
	"case_id" uuid NOT NULL,
	"case_revision" integer NOT NULL,
	"trial" integer NOT NULL,
	"status" text NOT NULL,
	"error" text,
	"grounded" jsonb NOT NULL,
	"dropped" jsonb NOT NULL,
	"found_expectation_ids" jsonb NOT NULL,
	"returned" integer DEFAULT 0 NOT NULL,
	"must_find_total" integer DEFAULT 0 NOT NULL,
	"must_find_found" integer DEFAULT 0 NOT NULL,
	"tp" integer DEFAULT 0 NOT NULL,
	"violations" integer DEFAULT 0 NOT NULL,
	"unlabelled" integer DEFAULT 0 NOT NULL,
	"duration_ms" integer,
	"cost_usd" double precision,
	"finished_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "eval_cases" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"agent_id" uuid,
	"skill_id" uuid,
	"name" text NOT NULL,
	"input_diff" text NOT NULL,
	"pr_meta" jsonb NOT NULL,
	"expectations" jsonb NOT NULL,
	"source_kind" text NOT NULL,
	"source_finding_id" uuid,
	"source_repo" text,
	"source_pr_number" integer,
	"revision" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "eval_cases_one_owner" CHECK (num_nonnulls("eval_cases"."agent_id", "eval_cases"."skill_id") = 1)
);
--> statement-breakpoint
CREATE TABLE "eval_datasets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"agent_id" uuid,
	"skill_id" uuid,
	"version" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "eval_datasets_one_owner" CHECK (num_nonnulls("eval_datasets"."agent_id", "eval_datasets"."skill_id") = 1)
);
--> statement-breakpoint
CREATE TABLE "eval_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"agent_id" uuid,
	"skill_id" uuid,
	"host_agent_id" uuid,
	"owner_name" text NOT NULL,
	"scope" text NOT NULL,
	"case_id" uuid,
	"status" text NOT NULL,
	"error" text,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	"trials" integer NOT NULL,
	"agent_version" integer NOT NULL,
	"skill_version" integer,
	"provider" text NOT NULL,
	"model" text NOT NULL,
	"strategy" text NOT NULL,
	"system_prompt" text NOT NULL,
	"dataset_version" integer NOT NULL,
	"cases_snapshot" jsonb NOT NULL,
	"case_trials_total" integer NOT NULL,
	"case_trials_completed" integer DEFAULT 0 NOT NULL,
	"recall" double precision,
	"precision" double precision,
	"grounding_pass_rate" double precision,
	"invalid_citations" integer DEFAULT 0 NOT NULL,
	"unlabelled" integer DEFAULT 0 NOT NULL,
	"cases_total" integer DEFAULT 0 NOT NULL,
	"cases_passed" integer DEFAULT 0 NOT NULL,
	"cases_error" integer DEFAULT 0 NOT NULL,
	"cost_usd" double precision,
	"duration_ms" integer,
	CONSTRAINT "eval_runs_one_owner" CHECK (num_nonnulls("eval_runs"."agent_id", "eval_runs"."skill_id") = 1)
);
--> statement-breakpoint
ALTER TABLE "eval_case_results" ADD CONSTRAINT "eval_case_results_run_id_eval_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."eval_runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eval_cases" ADD CONSTRAINT "eval_cases_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eval_cases" ADD CONSTRAINT "eval_cases_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eval_cases" ADD CONSTRAINT "eval_cases_skill_id_skills_id_fk" FOREIGN KEY ("skill_id") REFERENCES "public"."skills"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eval_cases" ADD CONSTRAINT "eval_cases_source_finding_id_findings_id_fk" FOREIGN KEY ("source_finding_id") REFERENCES "public"."findings"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eval_datasets" ADD CONSTRAINT "eval_datasets_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eval_datasets" ADD CONSTRAINT "eval_datasets_skill_id_skills_id_fk" FOREIGN KEY ("skill_id") REFERENCES "public"."skills"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eval_runs" ADD CONSTRAINT "eval_runs_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eval_runs" ADD CONSTRAINT "eval_runs_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eval_runs" ADD CONSTRAINT "eval_runs_skill_id_skills_id_fk" FOREIGN KEY ("skill_id") REFERENCES "public"."skills"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eval_runs" ADD CONSTRAINT "eval_runs_host_agent_id_agents_id_fk" FOREIGN KEY ("host_agent_id") REFERENCES "public"."agents"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "eval_case_results_run_idx" ON "eval_case_results" USING btree ("run_id");--> statement-breakpoint
CREATE INDEX "eval_case_results_case_finished_idx" ON "eval_case_results" USING btree ("case_id","finished_at");--> statement-breakpoint
CREATE INDEX "eval_cases_ws_idx" ON "eval_cases" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "eval_cases_agent_idx" ON "eval_cases" USING btree ("agent_id");--> statement-breakpoint
CREATE INDEX "eval_cases_skill_idx" ON "eval_cases" USING btree ("skill_id");--> statement-breakpoint
CREATE INDEX "eval_cases_finding_idx" ON "eval_cases" USING btree ("source_finding_id");--> statement-breakpoint
CREATE UNIQUE INDEX "eval_cases_agent_name_uq" ON "eval_cases" USING btree ("agent_id",lower("name")) WHERE "eval_cases"."agent_id" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "eval_cases_skill_name_uq" ON "eval_cases" USING btree ("skill_id",lower("name")) WHERE "eval_cases"."skill_id" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "eval_datasets_agent_uq" ON "eval_datasets" USING btree ("agent_id");--> statement-breakpoint
CREATE UNIQUE INDEX "eval_datasets_skill_uq" ON "eval_datasets" USING btree ("skill_id");--> statement-breakpoint
CREATE INDEX "eval_runs_ws_scope_started_idx" ON "eval_runs" USING btree ("workspace_id","scope","started_at");--> statement-breakpoint
CREATE INDEX "eval_runs_agent_scope_started_idx" ON "eval_runs" USING btree ("agent_id","scope","started_at");--> statement-breakpoint
CREATE INDEX "eval_runs_skill_scope_started_idx" ON "eval_runs" USING btree ("skill_id","scope","started_at");--> statement-breakpoint
CREATE INDEX "eval_runs_host_agent_idx" ON "eval_runs" USING btree ("host_agent_id");--> statement-breakpoint
CREATE INDEX "eval_runs_status_idx" ON "eval_runs" USING btree ("status");