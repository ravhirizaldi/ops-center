CREATE TABLE `ssh_credentials` (
	`id` text PRIMARY KEY NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`archived` integer DEFAULT false NOT NULL,
	`owner` text NOT NULL,
	`name` text NOT NULL,
	`kind` text NOT NULL,
	`sealed` text NOT NULL,
	FOREIGN KEY (`owner`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `ssh_credential_owner` ON `ssh_credentials` (`owner`);--> statement-breakpoint
CREATE TABLE `ssh_hosts` (
	`id` text PRIMARY KEY NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`archived` integer DEFAULT false NOT NULL,
	`owner` text NOT NULL,
	`credential` text NOT NULL,
	`via` text,
	`profile` text NOT NULL,
	`fingerprint` text,
	FOREIGN KEY (`owner`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`credential`) REFERENCES `ssh_credentials`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`via`) REFERENCES `ssh_hosts`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `ssh_host_owner` ON `ssh_hosts` (`owner`);