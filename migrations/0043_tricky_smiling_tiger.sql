CREATE TABLE `ssh_logs` (
	`id` text PRIMARY KEY NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`owner` text NOT NULL,
	`title` text NOT NULL,
	`created` integer NOT NULL,
	`expires` integer NOT NULL,
	`shared` integer DEFAULT false NOT NULL,
	FOREIGN KEY (`owner`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `ssh_log_expiry` ON `ssh_logs` (`expires`);--> statement-breakpoint
CREATE INDEX `ssh_log_owner` ON `ssh_logs` (`owner`,`created`);--> statement-breakpoint
ALTER TABLE `ssh_credentials` ADD `project` text REFERENCES projects(id);