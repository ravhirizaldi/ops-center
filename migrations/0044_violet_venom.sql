CREATE TABLE `ssh_preferences` (
	`owner` text PRIMARY KEY NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`appearance` text NOT NULL,
	FOREIGN KEY (`owner`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
