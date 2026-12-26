CREATE TABLE `alert_contacts` (
	`user` text PRIMARY KEY NOT NULL,
	`version` integer NOT NULL,
	`telegram` text,
	`email` text,
	FOREIGN KEY (`user`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `alert_contacts_telegram_unique` ON `alert_contacts` (`telegram`);--> statement-breakpoint
CREATE TABLE `alert_events` (
	`id` text PRIMARY KEY NOT NULL,
	`alert` text NOT NULL,
	`action` text NOT NULL,
	`actor` text,
	`createdAt` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	`task` text,
	`activity` text,
	FOREIGN KEY (`alert`) REFERENCES `alerts`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`actor`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`task`) REFERENCES `tasks`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`activity`) REFERENCES `daily_activities`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `alert_timeline` ON `alert_events` (`alert`,`createdAt`);--> statement-breakpoint
CREATE TABLE `alert_mail` (
	`id` text PRIMARY KEY NOT NULL,
	`alert` text NOT NULL,
	`user` text NOT NULL,
	`subject` text NOT NULL,
	`retryAt` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`alert`) REFERENCES `alerts`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`user`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `alert_mail_due` ON `alert_mail` (`retryAt`);--> statement-breakpoint
CREATE INDEX `mail_alert` ON `alert_mail` (`alert`);--> statement-breakpoint
CREATE TABLE `alert_policies` (
	`project` text PRIMARY KEY NOT NULL,
	`version` integer NOT NULL,
	`policy` text NOT NULL,
	FOREIGN KEY (`project`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `alert_sources` (
	`id` text PRIMARY KEY NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`project` text NOT NULL,
	`provider` text NOT NULL,
	`name` text NOT NULL,
	`digest` text NOT NULL,
	`disabled` integer DEFAULT false NOT NULL,
	FOREIGN KEY (`project`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `alert_sources_digest_unique` ON `alert_sources` (`digest`);--> statement-breakpoint
CREATE INDEX `sources_project` ON `alert_sources` (`project`);--> statement-breakpoint
CREATE TABLE `alerts` (
	`id` text PRIMARY KEY NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`project` text NOT NULL,
	`integration` text NOT NULL,
	`sensorId` text NOT NULL,
	`severity` text NOT NULL,
	`title` text NOT NULL,
	`message` text DEFAULT '' NOT NULL,
	`occurrences` integer DEFAULT 1 NOT NULL,
	`openedAt` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`lastAt` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`deadline` text NOT NULL,
	`backupAt` text NOT NULL,
	`responder` text,
	`acknowledgedAt` text,
	`recoveredAt` text,
	`closedAt` text,
	`stage` integer DEFAULT 0 NOT NULL,
	`routedTo` text,
	`nextAt` text,
	`chat` text,
	`messageId` integer,
	`telegramDue` integer,
	`mention` text,
	FOREIGN KEY (`project`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`integration`) REFERENCES `alert_sources`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`responder`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`routedTo`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`mention`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `open_problem` ON `alerts` (`integration`,`sensorId`) WHERE "alerts"."recoveredAt" is null;--> statement-breakpoint
CREATE INDEX `alert_queue` ON `alerts` (`project`,`recoveredAt`,`deadline`);--> statement-breakpoint
CREATE INDEX `alert_due` ON `alerts` (`nextAt`);--> statement-breakpoint
CREATE INDEX `telegram_due` ON `alerts` (`telegramDue`);