CREATE TABLE `android_push` (
	`session` text PRIMARY KEY NOT NULL,
	`token` text NOT NULL,
	`pending` text,
	`retryAt` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`session`) REFERENCES `sessions`(`hash`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `android_push_token_unique` ON `android_push` (`token`);