ALTER TABLE "shipments" ALTER COLUMN "status" SET DEFAULT 'OUT_FOR_DELIVERY';--> statement-breakpoint
ALTER TABLE "shipments" ALTER COLUMN "otp" SET DEFAULT '';--> statement-breakpoint
ALTER TABLE "delivery_attempts" ADD COLUMN IF NOT EXISTS "gps_accuracy_m" integer;--> statement-breakpoint
ALTER TABLE "delivery_attempts" ADD COLUMN IF NOT EXISTS "gps_fix_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "delivery_attempts" ADD COLUMN IF NOT EXISTS "signature_data" text;--> statement-breakpoint
ALTER TABLE "delivery_attempts" ADD COLUMN IF NOT EXISTS "signature_ref" text;--> statement-breakpoint
ALTER TABLE "delivery_attempts" ADD COLUMN IF NOT EXISTS "submitted_by" text;--> statement-breakpoint
ALTER TABLE "shipments" ADD COLUMN IF NOT EXISTS "otp_issued_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "shipments" ADD COLUMN IF NOT EXISTS "otp_issue_distance_m" integer;