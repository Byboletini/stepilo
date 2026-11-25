CREATE TABLE `employer_crawls` (
	`website` text PRIMARY KEY NOT NULL,
	`data` text NOT NULL,
	`next_at` text NOT NULL,
	`checked_at` text,
	`lease_until` integer DEFAULT 0 NOT NULL,
	`lease_token` text
);
--> statement-breakpoint
CREATE INDEX `employer_crawls_due_idx` ON `employer_crawls` (`next_at`,`lease_until`);--> statement-breakpoint
CREATE TABLE `employer_directory` (
	`id` text PRIMARY KEY NOT NULL,
	`country` text NOT NULL,
	`sector` text NOT NULL,
	`website` text NOT NULL,
	`data` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `employer_directory_country_sector_idx` ON `employer_directory` (`country`,`sector`);