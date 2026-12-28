CREATE TABLE `pager_drills` (
	`id` text PRIMARY KEY NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`engineer` text NOT NULL,
	`sender` text NOT NULL,
	`createdAt` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`deadline` text NOT NULL,
	`acknowledgedAt` text,
	`cancelledAt` text,
	FOREIGN KEY (`engineer`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`sender`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `drill_target` ON `pager_drills` (`engineer`,`deadline`);
