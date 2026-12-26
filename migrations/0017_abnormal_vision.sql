CREATE TABLE `document_requests` (
	`id` text PRIMARY KEY NOT NULL,
	`attachment` text NOT NULL,
	`user` text NOT NULL,
	`reason` text NOT NULL,
	`requested` integer NOT NULL,
	`status` text NOT NULL,
	`expires` integer NOT NULL,
	`decidedBy` text,
	`decided` integer,
	`response` text DEFAULT '' NOT NULL,
	`revokedBy` text,
	`revoked` integer,
	FOREIGN KEY (`attachment`) REFERENCES `attachments`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`user`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`decidedBy`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`revokedBy`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `document_request_history` ON `document_requests` (`attachment`,`user`,`requested`);--> statement-breakpoint
CREATE TABLE `document_shares` (
	`attachment` text NOT NULL,
	`user` text NOT NULL,
	`permission` text NOT NULL,
	PRIMARY KEY(`attachment`, `user`),
	FOREIGN KEY (`attachment`) REFERENCES `attachments`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`user`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
ALTER TABLE `attachments` ADD `visibility` text DEFAULT 'Workspace' NOT NULL;--> statement-breakpoint
ALTER TABLE `attachments` ADD `accessVersion` integer DEFAULT 1 NOT NULL;