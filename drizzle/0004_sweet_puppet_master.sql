CREATE TABLE `portal_accounts` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_id` text NOT NULL,
	`host` text NOT NULL,
	`email` text NOT NULL,
	`encrypted` text NOT NULL,
	`generated` integer DEFAULT 0 NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `portal_accounts_owner_host` ON `portal_accounts` (`owner_id`,`host`);--> statement-breakpoint
CREATE TABLE `portal_preferences` (
	`owner_id` text PRIMARY KEY NOT NULL,
	`data` text NOT NULL
);
