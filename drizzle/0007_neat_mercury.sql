CREATE TABLE `world_catalog` (
	`country` text PRIMARY KEY NOT NULL,
	`data` text NOT NULL,
	`checked_at` text NOT NULL,
	`job_count` integer DEFAULT 0 NOT NULL,
	`last_error` text
);
