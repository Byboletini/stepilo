CREATE TABLE `application_usage` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_id` text NOT NULL,
	`job_id` text NOT NULL,
	`period` text NOT NULL,
	`state` text NOT NULL,
	`reserved_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `billing_accounts` (
	`owner_id` text PRIMARY KEY NOT NULL,
	`customer_id` text,
	`subscription_id` text,
	`plan` text,
	`status` text DEFAULT 'inactive' NOT NULL,
	`trial_started_at` text,
	`trial_ends_at` text,
	`period_start` text,
	`period_end` text,
	`cancel_at_period_end` integer DEFAULT 0 NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `billing_customer_unique` ON `billing_accounts` (`customer_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `billing_subscription_unique` ON `billing_accounts` (`subscription_id`);--> statement-breakpoint
CREATE TABLE `billing_events` (
	`id` text PRIMARY KEY NOT NULL,
	`type` text NOT NULL,
	`state` text NOT NULL,
	`started_at` text NOT NULL,
	`processed_at` text,
	`customer_id` text,
	`subscription_id` text,
	`requires_review` integer DEFAULT 0 NOT NULL
);
