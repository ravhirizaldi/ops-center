PRAGMA defer_foreign_keys=ON;--> statement-breakpoint
CREATE TABLE `renewals_copy` AS SELECT * FROM `renewals`;--> statement-breakpoint
DROP TABLE `renewals`;--> statement-breakpoint
CREATE TABLE `renewals` (
	`id` text PRIMARY KEY NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`name` text NOT NULL,
	`customer` text,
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
INSERT INTO `renewals` SELECT * FROM `renewals_copy`;--> statement-breakpoint
DROP TABLE `renewals_copy`;--> statement-breakpoint
CREATE TRIGGER stop_renewal_push AFTER UPDATE ON renewals
WHEN NEW.end!=OLD.end OR NEW.deleted=1 OR NEW.status IN ('Archived','Cancelled')
BEGIN
  DELETE FROM push_deliveries WHERE notification IN
    (SELECT id FROM notifications WHERE kind='renewals' AND entity=NEW.id);
END;
--> statement-breakpoint
CREATE INDEX `renewal_expiry` ON `renewals` (`end`);--> statement-breakpoint
CREATE INDEX `renewal_workflow` ON `renewals` (`status`);--> statement-breakpoint
CREATE INDEX `renewal_client` ON `renewals` (`customer`);--> statement-breakpoint
CREATE INDEX `renewal_project` ON `renewals` (`project`);--> statement-breakpoint
CREATE INDEX `renewal_pic` ON `renewals` (`pic`);--> statement-breakpoint
CREATE INDEX `renewal_category` ON `renewals` (`category`);
