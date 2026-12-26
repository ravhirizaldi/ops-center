CREATE TABLE `push_deliveries` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`notification` text NOT NULL,
	`endpoint` text NOT NULL,
	`retryAt` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`notification`) REFERENCES `notifications`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`endpoint`) REFERENCES `push_subscriptions`(`endpoint`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `push_once` ON `push_deliveries` (`notification`,`endpoint`);--> statement-breakpoint
CREATE INDEX `push_retry` ON `push_deliveries` (`retryAt`);--> statement-breakpoint
CREATE TABLE `renewal_checks` (
	`day` text PRIMARY KEY NOT NULL,
	`createdAt` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `renewal_events` (
	`id` text PRIMARY KEY NOT NULL,
	`renewal` text NOT NULL,
	`expiry` text NOT NULL,
	`event` text NOT NULL,
	`createdAt` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`renewal`) REFERENCES `renewals`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `renewal_event_once` ON `renewal_events` (`renewal`,`expiry`,`event`);--> statement-breakpoint
CREATE TABLE `renewal_periods` (
	`renewal` text NOT NULL,
	`period` integer NOT NULL,
	`actor` text NOT NULL,
	`createdAt` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`before` text NOT NULL,
	`after` text NOT NULL,
	`reference` text DEFAULT '' NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	PRIMARY KEY(`renewal`, `period`),
	FOREIGN KEY (`renewal`) REFERENCES `renewals`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`actor`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `renewals` (
	`id` text PRIMARY KEY NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`name` text NOT NULL,
	`customer` text NOT NULL,
	`project` text,
	`pic` text NOT NULL,
	`team` text,
	`category` text NOT NULL,
	`status` text NOT NULL,
	`start` text NOT NULL,
	`end` text NOT NULL,
	`details` text NOT NULL,
	`period` integer DEFAULT 1 NOT NULL,
	`updatedAt` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`renewedAt` text,
	`deleted` integer DEFAULT false NOT NULL,
	FOREIGN KEY (`customer`) REFERENCES `clients`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`project`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`pic`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`team`) REFERENCES `teams`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `renewal_expiry` ON `renewals` (`end`);--> statement-breakpoint
CREATE INDEX `renewal_workflow` ON `renewals` (`status`);--> statement-breakpoint
CREATE INDEX `renewal_client` ON `renewals` (`customer`);--> statement-breakpoint
CREATE INDEX `renewal_project` ON `renewals` (`project`);--> statement-breakpoint
CREATE INDEX `renewal_pic` ON `renewals` (`pic`);--> statement-breakpoint
CREATE INDEX `renewal_category` ON `renewals` (`category`);--> statement-breakpoint
ALTER TABLE `attachments` ADD `renewal` text REFERENCES renewals(id);--> statement-breakpoint
ALTER TABLE `attachments` ADD `period` integer;--> statement-breakpoint
CREATE INDEX `renewal_files` ON `attachments` (`renewal`,`period`);