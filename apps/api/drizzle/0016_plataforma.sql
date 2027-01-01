ALTER TABLE "organizations" ADD COLUMN "suspended_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "delete_after" timestamp with time zone;--> statement-breakpoint
-- Endereços que passaram a ser do serviço, como `admin`, ganham um número (SUB-06).
UPDATE "organizations" SET "slug" = "slug" || '-' || (1000 + floor(random() * 899000))::int
WHERE "slug" IN ('admin', 'api', 'app', 'auth', 'ftp', 'login', 'mail', 'mcp', 'ninbi', 'plataforma', 'smtp', 'static', 'status', 'suporte', 'www');
