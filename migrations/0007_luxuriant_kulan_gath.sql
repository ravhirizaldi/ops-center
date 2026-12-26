CREATE TABLE `push_subscriptions` (
	`endpoint` text PRIMARY KEY NOT NULL,
	`session` text NOT NULL,
	`p256dh` text NOT NULL,
	`auth` text NOT NULL,
	`pending` text,
	`retryAt` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`session`) REFERENCES `sessions`(`hash`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `push_subscriptions_session_unique` ON `push_subscriptions` (`session`);