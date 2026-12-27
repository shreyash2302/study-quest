CREATE TABLE "hunter_profiles" (
	"id" uuid PRIMARY KEY,
	"state" jsonb NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
