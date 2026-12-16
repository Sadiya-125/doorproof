CREATE TABLE IF NOT EXISTS "customer_locations" (
	"shipment_id" text PRIMARY KEY NOT NULL,
	"requested_at" timestamp with time zone,
	"lat" double precision,
	"lng" double precision,
	"accuracy_m" integer,
	"source" text,
	"shared_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "delivery_attempts" ADD COLUMN IF NOT EXISTS "customer_lat" double precision;--> statement-breakpoint
ALTER TABLE "delivery_attempts" ADD COLUMN IF NOT EXISTS "customer_lng" double precision;--> statement-breakpoint
ALTER TABLE "delivery_attempts" ADD COLUMN IF NOT EXISTS "customer_distance_m" integer;--> statement-breakpoint
ALTER TABLE "delivery_attempts" ADD COLUMN IF NOT EXISTS "customer_location_source" text;--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "customer_locations" ADD CONSTRAINT "customer_locations_shipment_id_shipments_id_fk" FOREIGN KEY ("shipment_id") REFERENCES "public"."shipments"("id") ON DELETE no action ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;