CREATE TABLE `meeting_minutes` (
	`event` text NOT NULL,
	`revision` integer NOT NULL,
	`version` integer NOT NULL,
	`document` text NOT NULL,
	`finalized` integer DEFAULT false NOT NULL,
	`author` text NOT NULL,
	`updatedBy` text NOT NULL,
	`updatedAt` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	PRIMARY KEY(`event`, `revision`),
	FOREIGN KEY (`event`) REFERENCES `schedules`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`author`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`updatedBy`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
