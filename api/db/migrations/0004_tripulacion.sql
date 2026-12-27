-- Las claves foráneas toman campaigns y users un instante: si están ocupadas, falla sin cambiar nada en vez de frenar a la API.
SET LOCAL lock_timeout = '5s';--> statement-breakpoint
CREATE TABLE "ability_priorities" (
	"user_id" uuid NOT NULL,
	"ability_id" text NOT NULL,
	"priority" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ability_priorities_user_id_ability_id_pk" PRIMARY KEY("user_id","ability_id"),
	CONSTRAINT "ability_priorities_priority_check" CHECK ("ability_priorities"."priority" IN ('wanted', 'useful', 'unwanted'))
);
--> statement-breakpoint
CREATE TABLE "crew_members" (
	"campaign_id" uuid NOT NULL,
	"id" uuid NOT NULL,
	"ability_id" text NOT NULL,
	"section" text NOT NULL,
	"rank" smallint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "crew_members_campaign_id_id_pk" PRIMARY KEY("campaign_id","id"),
	CONSTRAINT "crew_members_section_check" CHECK ("crew_members"."section" IN ('security', 'recon', 'science', 'engineering')),
	CONSTRAINT "crew_members_rank_check" CHECK ("crew_members"."rank" BETWEEN 1 AND 3)
);
--> statement-breakpoint
ALTER TABLE "ability_priorities" ADD CONSTRAINT "ability_priorities_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crew_members" ADD CONSTRAINT "crew_members_campaign_id_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."campaigns"("id") ON DELETE cascade ON UPDATE no action;