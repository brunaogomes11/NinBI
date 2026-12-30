CREATE TABLE "memberships" (
	"organization_id" uuid DEFAULT nullif(current_setting('app.organization_id', true), '')::uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"role" "role" NOT NULL,
	"status" "user_status" DEFAULT 'ACTIVE' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "memberships_organization_id_user_id_pk" PRIMARY KEY("organization_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "organizations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(80) NOT NULL,
	"slug" varchar(60) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "organizations_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
-- Uma instalação com usuários vira a primeira organização, com todos como membros (MIG-01).
INSERT INTO "organizations" ("name", "slug")
SELECT 'Minha organização', 'minha-organizacao'
WHERE EXISTS (SELECT 1 FROM "users");
--> statement-breakpoint
INSERT INTO "memberships" ("organization_id", "user_id", "role", "status", "created_at", "updated_at")
SELECT o."id", u."id", u."role", u."status", u."created_at", u."updated_at"
FROM "users" u CROSS JOIN "organizations" o;
--> statement-breakpoint
-- O padrão de "organization_id" lê esta variável: cada ADD COLUMN abaixo já preenche as linhas
-- existentes com a primeira organização. Vale só até o fim da transação.
SELECT set_config('app.organization_id', (SELECT "id"::text FROM "organizations"), true);
--> statement-breakpoint
ALTER TABLE "llm_settings" DROP CONSTRAINT "llm_settings_single_row";
--> statement-breakpoint
ALTER TABLE "assistant_messages" DROP CONSTRAINT "assistant_messages_dashboard_id_dashboards_id_fk";
--> statement-breakpoint
ALTER TABLE "assistant_messages" DROP CONSTRAINT "assistant_messages_user_id_users_id_fk";
--> statement-breakpoint
ALTER TABLE "connection_schemas" DROP CONSTRAINT "connection_schemas_connection_id_connections_id_fk";
--> statement-breakpoint
ALTER TABLE "dashboard_shares" DROP CONSTRAINT "dashboard_shares_dashboard_id_dashboards_id_fk";
--> statement-breakpoint
ALTER TABLE "dashboard_shares" DROP CONSTRAINT "dashboard_shares_user_id_users_id_fk";
--> statement-breakpoint
ALTER TABLE "dashboard_shares" DROP CONSTRAINT "dashboard_shares_team_id_teams_id_fk";
--> statement-breakpoint
ALTER TABLE "dashboard_shares" DROP CONSTRAINT "dashboard_shares_created_by_users_id_fk";
--> statement-breakpoint
ALTER TABLE "dashboard_tabs" DROP CONSTRAINT "dashboard_tabs_dashboard_id_dashboards_id_fk";
--> statement-breakpoint
ALTER TABLE "dashboards" DROP CONSTRAINT "dashboards_owner_id_users_id_fk";
--> statement-breakpoint
ALTER TABLE "dashboards" DROP CONSTRAINT "dashboards_connection_id_connections_id_fk";
--> statement-breakpoint
ALTER TABLE "oauth_grants" DROP CONSTRAINT "oauth_grants_user_id_users_id_fk";
--> statement-breakpoint
ALTER TABLE "schema_example_opt_outs" DROP CONSTRAINT "schema_example_opt_outs_connection_id_connections_id_fk";
--> statement-breakpoint
ALTER TABLE "sidebar_layouts" DROP CONSTRAINT "sidebar_layouts_user_id_users_id_fk";
--> statement-breakpoint
ALTER TABLE "team_members" DROP CONSTRAINT "team_members_team_id_teams_id_fk";
--> statement-breakpoint
ALTER TABLE "team_members" DROP CONSTRAINT "team_members_user_id_users_id_fk";
--> statement-breakpoint
ALTER TABLE "widgets" DROP CONSTRAINT "widgets_dashboard_id_dashboards_id_fk";
--> statement-breakpoint
ALTER TABLE "widgets" DROP CONSTRAINT "widgets_tab_id_dashboard_tabs_id_fk";
--> statement-breakpoint
ALTER TABLE "widgets" DROP CONSTRAINT "widgets_mcp_connection_id_mcp_connections_id_fk";
--> statement-breakpoint
DROP INDEX "connections_name_lower_uq";
--> statement-breakpoint
DROP INDEX "oauth_grants_active_uq";
--> statement-breakpoint
DROP INDEX "teams_name_lower_uq";
--> statement-breakpoint
ALTER TABLE "sidebar_layouts" DROP CONSTRAINT "sidebar_layouts_pkey";
--> statement-breakpoint
ALTER TABLE "llm_settings" DROP COLUMN "id";
--> statement-breakpoint
ALTER TABLE "assistant_messages" ADD COLUMN "organization_id" uuid DEFAULT nullif(current_setting('app.organization_id', true), '')::uuid NOT NULL;
--> statement-breakpoint
ALTER TABLE "connection_schemas" ADD COLUMN "organization_id" uuid DEFAULT nullif(current_setting('app.organization_id', true), '')::uuid NOT NULL;
--> statement-breakpoint
ALTER TABLE "connections" ADD COLUMN "organization_id" uuid DEFAULT nullif(current_setting('app.organization_id', true), '')::uuid NOT NULL;
--> statement-breakpoint
ALTER TABLE "dashboard_shares" ADD COLUMN "organization_id" uuid DEFAULT nullif(current_setting('app.organization_id', true), '')::uuid NOT NULL;
--> statement-breakpoint
ALTER TABLE "dashboard_tabs" ADD COLUMN "organization_id" uuid DEFAULT nullif(current_setting('app.organization_id', true), '')::uuid NOT NULL;
--> statement-breakpoint
ALTER TABLE "dashboards" ADD COLUMN "organization_id" uuid DEFAULT nullif(current_setting('app.organization_id', true), '')::uuid NOT NULL;
--> statement-breakpoint
ALTER TABLE "llm_settings" ADD COLUMN "organization_id" uuid PRIMARY KEY DEFAULT nullif(current_setting('app.organization_id', true), '')::uuid NOT NULL;
--> statement-breakpoint
ALTER TABLE "mcp_connections" ADD COLUMN "organization_id" uuid DEFAULT nullif(current_setting('app.organization_id', true), '')::uuid NOT NULL;
--> statement-breakpoint
ALTER TABLE "oauth_grants" ADD COLUMN "organization_id" uuid DEFAULT nullif(current_setting('app.organization_id', true), '')::uuid NOT NULL;
--> statement-breakpoint
ALTER TABLE "schema_example_opt_outs" ADD COLUMN "organization_id" uuid DEFAULT nullif(current_setting('app.organization_id', true), '')::uuid NOT NULL;
--> statement-breakpoint
ALTER TABLE "sidebar_layouts" ADD COLUMN "organization_id" uuid DEFAULT nullif(current_setting('app.organization_id', true), '')::uuid NOT NULL;
--> statement-breakpoint
ALTER TABLE "team_members" ADD COLUMN "organization_id" uuid DEFAULT nullif(current_setting('app.organization_id', true), '')::uuid NOT NULL;
--> statement-breakpoint
ALTER TABLE "teams" ADD COLUMN "organization_id" uuid DEFAULT nullif(current_setting('app.organization_id', true), '')::uuid NOT NULL;
--> statement-breakpoint
ALTER TABLE "widgets" ADD COLUMN "organization_id" uuid DEFAULT nullif(current_setting('app.organization_id', true), '')::uuid NOT NULL;
--> statement-breakpoint
ALTER TABLE "sidebar_layouts" ADD CONSTRAINT "sidebar_layouts_organization_id_user_id_pk" PRIMARY KEY("organization_id","user_id");
--> statement-breakpoint
ALTER TABLE "connections" ADD CONSTRAINT "connections_id_organization_uq" UNIQUE("id","organization_id");
--> statement-breakpoint
ALTER TABLE "dashboard_tabs" ADD CONSTRAINT "dashboard_tabs_id_organization_uq" UNIQUE("id","organization_id");
--> statement-breakpoint
ALTER TABLE "dashboards" ADD CONSTRAINT "dashboards_id_organization_uq" UNIQUE("id","organization_id");
--> statement-breakpoint
ALTER TABLE "mcp_connections" ADD CONSTRAINT "mcp_connections_id_organization_uq" UNIQUE("id","organization_id");
--> statement-breakpoint
ALTER TABLE "teams" ADD CONSTRAINT "teams_id_organization_uq" UNIQUE("id","organization_id");
--> statement-breakpoint
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "assistant_messages" ADD CONSTRAINT "assistant_messages_dashboard_fk" FOREIGN KEY ("dashboard_id","organization_id") REFERENCES "public"."dashboards"("id","organization_id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "assistant_messages" ADD CONSTRAINT "assistant_messages_member_fk" FOREIGN KEY ("organization_id","user_id") REFERENCES "public"."memberships"("organization_id","user_id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "connection_schemas" ADD CONSTRAINT "connection_schemas_connection_fk" FOREIGN KEY ("connection_id","organization_id") REFERENCES "public"."connections"("id","organization_id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "connections" ADD CONSTRAINT "connections_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "dashboard_shares" ADD CONSTRAINT "dashboard_shares_dashboard_fk" FOREIGN KEY ("dashboard_id","organization_id") REFERENCES "public"."dashboards"("id","organization_id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "dashboard_shares" ADD CONSTRAINT "dashboard_shares_member_fk" FOREIGN KEY ("organization_id","user_id") REFERENCES "public"."memberships"("organization_id","user_id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "dashboard_shares" ADD CONSTRAINT "dashboard_shares_team_fk" FOREIGN KEY ("team_id","organization_id") REFERENCES "public"."teams"("id","organization_id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "dashboard_shares" ADD CONSTRAINT "dashboard_shares_created_by_fk" FOREIGN KEY ("organization_id","created_by") REFERENCES "public"."memberships"("organization_id","user_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "dashboard_tabs" ADD CONSTRAINT "dashboard_tabs_dashboard_fk" FOREIGN KEY ("dashboard_id","organization_id") REFERENCES "public"."dashboards"("id","organization_id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "dashboards" ADD CONSTRAINT "dashboards_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "dashboards" ADD CONSTRAINT "dashboards_owner_fk" FOREIGN KEY ("organization_id","owner_id") REFERENCES "public"."memberships"("organization_id","user_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "dashboards" ADD CONSTRAINT "dashboards_connection_fk" FOREIGN KEY ("connection_id","organization_id") REFERENCES "public"."connections"("id","organization_id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "llm_settings" ADD CONSTRAINT "llm_settings_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "mcp_connections" ADD CONSTRAINT "mcp_connections_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "oauth_grants" ADD CONSTRAINT "oauth_grants_member_fk" FOREIGN KEY ("organization_id","user_id") REFERENCES "public"."memberships"("organization_id","user_id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "schema_example_opt_outs" ADD CONSTRAINT "schema_example_opt_outs_connection_fk" FOREIGN KEY ("connection_id","organization_id") REFERENCES "public"."connections"("id","organization_id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "sidebar_layouts" ADD CONSTRAINT "sidebar_layouts_member_fk" FOREIGN KEY ("organization_id","user_id") REFERENCES "public"."memberships"("organization_id","user_id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "team_members" ADD CONSTRAINT "team_members_team_fk" FOREIGN KEY ("team_id","organization_id") REFERENCES "public"."teams"("id","organization_id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "team_members" ADD CONSTRAINT "team_members_member_fk" FOREIGN KEY ("organization_id","user_id") REFERENCES "public"."memberships"("organization_id","user_id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "teams" ADD CONSTRAINT "teams_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "widgets" ADD CONSTRAINT "widgets_dashboard_fk" FOREIGN KEY ("dashboard_id","organization_id") REFERENCES "public"."dashboards"("id","organization_id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "widgets" ADD CONSTRAINT "widgets_tab_fk" FOREIGN KEY ("tab_id","organization_id") REFERENCES "public"."dashboard_tabs"("id","organization_id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "widgets" ADD CONSTRAINT "widgets_mcp_connection_fk" FOREIGN KEY ("mcp_connection_id","organization_id") REFERENCES "public"."mcp_connections"("id","organization_id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "memberships_user_id_idx" ON "memberships" USING btree ("user_id");
--> statement-breakpoint
CREATE INDEX "dashboards_organization_id_idx" ON "dashboards" USING btree ("organization_id");
--> statement-breakpoint
CREATE INDEX "mcp_connections_organization_id_idx" ON "mcp_connections" USING btree ("organization_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "connections_name_lower_uq" ON "connections" USING btree ("organization_id",lower("name"));
--> statement-breakpoint
CREATE UNIQUE INDEX "oauth_grants_active_uq" ON "oauth_grants" USING btree ("organization_id","user_id","client_id") WHERE "oauth_grants"."revoked_at" IS NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX "teams_name_lower_uq" ON "teams" USING btree ("organization_id",lower("name"));
--> statement-breakpoint
ALTER TABLE "users" DROP COLUMN "role";
--> statement-breakpoint
ALTER TABLE "users" DROP COLUMN "status";
--> statement-breakpoint
ALTER TABLE "memberships" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "assistant_messages" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "connection_schemas" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "connections" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "dashboard_shares" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "dashboard_tabs" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "dashboards" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "llm_settings" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "mcp_connections" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "oauth_grants" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "schema_example_opt_outs" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "sidebar_layouts" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "team_members" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "teams" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "users" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "widgets" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "organization_isolation" ON "assistant_messages" AS PERMISSIVE FOR ALL TO public USING (organization_id = nullif(current_setting('app.organization_id', true), '')::uuid) WITH CHECK (organization_id = nullif(current_setting('app.organization_id', true), '')::uuid);
--> statement-breakpoint
CREATE POLICY "organization_isolation" ON "connection_schemas" AS PERMISSIVE FOR ALL TO public USING (organization_id = nullif(current_setting('app.organization_id', true), '')::uuid) WITH CHECK (organization_id = nullif(current_setting('app.organization_id', true), '')::uuid);
--> statement-breakpoint
CREATE POLICY "organization_isolation" ON "connections" AS PERMISSIVE FOR ALL TO public USING (organization_id = nullif(current_setting('app.organization_id', true), '')::uuid) WITH CHECK (organization_id = nullif(current_setting('app.organization_id', true), '')::uuid);
--> statement-breakpoint
CREATE POLICY "organization_isolation" ON "dashboard_shares" AS PERMISSIVE FOR ALL TO public USING (organization_id = nullif(current_setting('app.organization_id', true), '')::uuid) WITH CHECK (organization_id = nullif(current_setting('app.organization_id', true), '')::uuid);
--> statement-breakpoint
CREATE POLICY "organization_isolation" ON "dashboard_tabs" AS PERMISSIVE FOR ALL TO public USING (organization_id = nullif(current_setting('app.organization_id', true), '')::uuid) WITH CHECK (organization_id = nullif(current_setting('app.organization_id', true), '')::uuid);
--> statement-breakpoint
CREATE POLICY "organization_isolation" ON "dashboards" AS PERMISSIVE FOR ALL TO public USING (organization_id = nullif(current_setting('app.organization_id', true), '')::uuid) WITH CHECK (organization_id = nullif(current_setting('app.organization_id', true), '')::uuid);
--> statement-breakpoint
CREATE POLICY "organization_isolation" ON "llm_settings" AS PERMISSIVE FOR ALL TO public USING (organization_id = nullif(current_setting('app.organization_id', true), '')::uuid) WITH CHECK (organization_id = nullif(current_setting('app.organization_id', true), '')::uuid);
--> statement-breakpoint
CREATE POLICY "organization_isolation" ON "mcp_connections" AS PERMISSIVE FOR ALL TO public USING (organization_id = nullif(current_setting('app.organization_id', true), '')::uuid) WITH CHECK (organization_id = nullif(current_setting('app.organization_id', true), '')::uuid);
--> statement-breakpoint
CREATE POLICY "organization_isolation" ON "oauth_grants" AS PERMISSIVE FOR ALL TO public USING (organization_id = nullif(current_setting('app.organization_id', true), '')::uuid) WITH CHECK (organization_id = nullif(current_setting('app.organization_id', true), '')::uuid);
--> statement-breakpoint
CREATE POLICY "organization_isolation" ON "schema_example_opt_outs" AS PERMISSIVE FOR ALL TO public USING (organization_id = nullif(current_setting('app.organization_id', true), '')::uuid) WITH CHECK (organization_id = nullif(current_setting('app.organization_id', true), '')::uuid);
--> statement-breakpoint
CREATE POLICY "organization_isolation" ON "sidebar_layouts" AS PERMISSIVE FOR ALL TO public USING (organization_id = nullif(current_setting('app.organization_id', true), '')::uuid) WITH CHECK (organization_id = nullif(current_setting('app.organization_id', true), '')::uuid);
--> statement-breakpoint
CREATE POLICY "organization_isolation" ON "team_members" AS PERMISSIVE FOR ALL TO public USING (organization_id = nullif(current_setting('app.organization_id', true), '')::uuid) WITH CHECK (organization_id = nullif(current_setting('app.organization_id', true), '')::uuid);
--> statement-breakpoint
CREATE POLICY "organization_isolation" ON "teams" AS PERMISSIVE FOR ALL TO public USING (organization_id = nullif(current_setting('app.organization_id', true), '')::uuid) WITH CHECK (organization_id = nullif(current_setting('app.organization_id', true), '')::uuid);
--> statement-breakpoint
CREATE POLICY "users_of_organization_select" ON "users" AS PERMISSIVE FOR SELECT TO public USING (exists (select 1 from memberships m where m.user_id = users.id));
--> statement-breakpoint
CREATE POLICY "users_of_organization_update" ON "users" AS PERMISSIVE FOR UPDATE TO public USING (exists (select 1 from memberships m where m.user_id = users.id));
--> statement-breakpoint
CREATE POLICY "users_insert" ON "users" AS PERMISSIVE FOR INSERT TO public WITH CHECK (true);
--> statement-breakpoint
CREATE POLICY "organization_isolation" ON "widgets" AS PERMISSIVE FOR ALL TO public USING (organization_id = nullif(current_setting('app.organization_id', true), '')::uuid) WITH CHECK (organization_id = nullif(current_setting('app.organization_id', true), '')::uuid);
--> statement-breakpoint
CREATE POLICY "organization_isolation" ON "memberships" AS PERMISSIVE FOR ALL TO public USING (organization_id = nullif(current_setting('app.organization_id', true), '')::uuid) WITH CHECK (organization_id = nullif(current_setting('app.organization_id', true), '')::uuid);
