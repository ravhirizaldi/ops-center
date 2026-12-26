CREATE TABLE `daily_activities` (
	`id` text PRIMARY KEY NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`archived` integer DEFAULT false NOT NULL,
	`date` text NOT NULL,
	`member` text NOT NULL,
	`title` text NOT NULL,
	`source` text NOT NULL,
	`category` text NOT NULL,
	`ticket` text DEFAULT '' NOT NULL,
	`request` text DEFAULT '' NOT NULL,
	`performed` text DEFAULT '' NOT NULL,
	`project` text,
	`task` text,
	`client` text DEFAULT '' NOT NULL,
	`location` text DEFAULT '' NOT NULL,
	`workMode` text NOT NULL,
	`startTime` text DEFAULT '' NOT NULL,
	`endTime` text DEFAULT '' NOT NULL,
	`status` text NOT NULL,
	`result` text DEFAULT '' NOT NULL,
	`followUp` text DEFAULT '' NOT NULL,
	`required` integer DEFAULT false NOT NULL,
	`createdAt` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`member`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`project`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`task`) REFERENCES `tasks`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `daily_date` ON `daily_activities` (`archived`,`date`);--> statement-breakpoint
CREATE INDEX `daily_member` ON `daily_activities` (`member`,`date`);--> statement-breakpoint
CREATE INDEX `daily_project` ON `daily_activities` (`project`,`date`);--> statement-breakpoint
CREATE INDEX `daily_task` ON `daily_activities` (`task`,`date`);--> statement-breakpoint
CREATE TABLE `daily_references` (
	`activity` text NOT NULL,
	`url` text NOT NULL,
	PRIMARY KEY(`activity`, `url`),
	FOREIGN KEY (`activity`) REFERENCES `daily_activities`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
ALTER TABLE `attachments` ADD `activity` text REFERENCES daily_activities(id);--> statement-breakpoint
ALTER TABLE `attachments` ADD `branding` integer DEFAULT false NOT NULL;--> statement-breakpoint
CREATE INDEX `daily_evidence` ON `attachments` (`activity`,`deleted`);--> statement-breakpoint
ALTER TABLE `users` ADD `superior` text REFERENCES users(id);--> statement-breakpoint
INSERT OR IGNORE INTO app_settings(key,value,data_type,category,description) VALUES
('requestSources','["Microsoft Teams","Ticketing System","Client PIC","Email","WhatsApp","Phone Call","Internal Assignment","Scheduled Maintenance","Self-Initiated","Other"]','array','Operations','Daily request sources'),
('activityCategories','["Application Development","Application Maintenance","Troubleshooting","Network Support","Infrastructure Support","Service Desk","Preventive Maintenance","Corrective Maintenance","Deployment","Installation","Configuration","Monitoring","Site Survey","Meeting","Documentation","Technical Coordination","Training","Internal Administration","Other"]','array','Operations','Daily activity categories');
