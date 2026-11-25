CREATE TABLE `delivery_usage` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_id` text NOT NULL,
	`job_id` text NOT NULL,
	`period` text NOT NULL,
	`state` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `delivery_usage_owner_job` ON `delivery_usage` (`owner_id`,`job_id`);--> statement-breakpoint
CREATE INDEX `delivery_usage_period` ON `delivery_usage` (`owner_id`,`period`,`state`);