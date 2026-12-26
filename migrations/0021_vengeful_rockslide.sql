CREATE TABLE `lab_entries` (
	`id` text PRIMARY KEY NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`archived` integer DEFAULT false NOT NULL,
	`owner` text NOT NULL,
	`team` text,
	`title` text NOT NULL,
	`content` text NOT NULL,
	`updatedAt` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`owner`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`team`) REFERENCES `teams`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `lab_owner` ON `lab_entries` (`owner`,`updatedAt`);--> statement-breakpoint
CREATE INDEX `lab_team` ON `lab_entries` (`team`,`updatedAt`);--> statement-breakpoint
CREATE TABLE `lab_history` (
	`entry` text NOT NULL,
	`version` integer NOT NULL,
	`snapshot` text NOT NULL,
	PRIMARY KEY(`entry`, `version`),
	FOREIGN KEY (`entry`) REFERENCES `lab_entries`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `lab_links` (
	`entry` text NOT NULL,
	`href` text NOT NULL,
	`label` text DEFAULT '' NOT NULL,
	PRIMARY KEY(`entry`, `href`),
	FOREIGN KEY (`entry`) REFERENCES `lab_entries`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `lab_stars` (
	`user` text NOT NULL,
	`target` text NOT NULL,
	PRIMARY KEY(`user`, `target`),
	FOREIGN KEY (`user`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
