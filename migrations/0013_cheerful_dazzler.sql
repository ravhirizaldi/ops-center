ALTER TABLE `attachments` ADD `schedule` text REFERENCES schedules(id);--> statement-breakpoint
CREATE INDEX `event_files` ON `attachments` (`schedule`,`deleted`,`createdAt`);--> statement-breakpoint
ALTER TABLE `task_comments` ADD `schedule` text REFERENCES schedules(id);--> statement-breakpoint
CREATE INDEX `event_discussion` ON `task_comments` (`schedule`,`createdAt`);