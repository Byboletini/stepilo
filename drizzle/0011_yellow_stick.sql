CREATE INDEX `portal_sessions_owner_job_idx` ON `portal_sessions` (`owner_id`,`job_id`);--> statement-breakpoint
CREATE INDEX `submissions_owner_job_idx` ON `submissions` (`owner_id`,`job_id`);