CREATE TABLE `apple_billing_accounts` (
	`owner_id` text PRIMARY KEY NOT NULL,
	`account_token` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `apple_billing_accounts_account_token_unique` ON `apple_billing_accounts` (`account_token`);--> statement-breakpoint
CREATE TABLE `apple_subscriptions` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_id` text NOT NULL,
	`environment` text NOT NULL,
	`original_transaction_id` text NOT NULL,
	`product_id` text NOT NULL,
	`status` text NOT NULL,
	`period_start` integer NOT NULL,
	`period_end` integer NOT NULL,
	`cancel_at_period_end` integer NOT NULL,
	`checked_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `apple_subscriptions_owner_environment` ON `apple_subscriptions` (`owner_id`,`environment`);