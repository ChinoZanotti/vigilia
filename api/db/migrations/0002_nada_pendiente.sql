-- Si la tabla está ocupada, falla sin cambiar nada en vez de frenar a la API.
SET LOCAL lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "place_records" ADD COLUMN "done" boolean DEFAULT false NOT NULL;
