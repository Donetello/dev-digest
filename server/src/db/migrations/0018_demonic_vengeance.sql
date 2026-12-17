CREATE TABLE "agent_context_documents" (
	"agent_id" uuid NOT NULL,
	"repo_id" uuid NOT NULL,
	"path" text NOT NULL,
	"order" integer NOT NULL,
	CONSTRAINT "agent_context_documents_agent_id_repo_id_order_pk" PRIMARY KEY("agent_id","repo_id","order")
);
--> statement-breakpoint
CREATE TABLE "skill_context_documents" (
	"skill_id" uuid NOT NULL,
	"repo_id" uuid NOT NULL,
	"path" text NOT NULL,
	"order" integer NOT NULL,
	CONSTRAINT "skill_context_documents_skill_id_repo_id_order_pk" PRIMARY KEY("skill_id","repo_id","order")
);
--> statement-breakpoint
ALTER TABLE "agent_context_documents" ADD CONSTRAINT "agent_context_documents_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_context_documents" ADD CONSTRAINT "agent_context_documents_repo_id_repos_id_fk" FOREIGN KEY ("repo_id") REFERENCES "public"."repos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "skill_context_documents" ADD CONSTRAINT "skill_context_documents_skill_id_skills_id_fk" FOREIGN KEY ("skill_id") REFERENCES "public"."skills"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "skill_context_documents" ADD CONSTRAINT "skill_context_documents_repo_id_repos_id_fk" FOREIGN KEY ("repo_id") REFERENCES "public"."repos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "agent_context_documents_repo_idx" ON "agent_context_documents" USING btree ("repo_id");--> statement-breakpoint
CREATE INDEX "skill_context_documents_repo_idx" ON "skill_context_documents" USING btree ("repo_id");