ALTER TYPE "public"."gift_movement_kind" ADD VALUE 'undo';--> statement-breakpoint
ALTER TABLE "gift_movement" ADD COLUMN "reverses_client_id" uuid;--> statement-breakpoint
ALTER TABLE "gift_movement" ADD CONSTRAINT "gift_movement_reverses_client_id_gift_movement_client_id_fk" FOREIGN KEY ("reverses_client_id") REFERENCES "public"."gift_movement"("client_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gift_movement" ADD CONSTRAINT "gift_movement_reverses_client_id_unique" UNIQUE("reverses_client_id");