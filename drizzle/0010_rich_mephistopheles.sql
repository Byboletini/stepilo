CREATE TABLE `agent_queue` (
	`owner_id` text PRIMARY KEY NOT NULL,
	`due_at` text NOT NULL,
	`lease_until` integer DEFAULT 0 NOT NULL,
	`lease_token` text,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `agent_queue_due_idx` ON `agent_queue` (`due_at`,`lease_until`);