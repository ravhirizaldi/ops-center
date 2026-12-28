CREATE TABLE `android_grants` (
	`hash` text PRIMARY KEY NOT NULL,
	`session` text NOT NULL,
	`challenge` text NOT NULL,
	`expires` integer NOT NULL,
	FOREIGN KEY (`session`) REFERENCES `sessions`(`hash`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `sessions` ADD `androidKey` text;