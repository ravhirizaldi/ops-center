ALTER TABLE `daily_activities` ADD `chargeable` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `projects` ADD `originProject` text REFERENCES projects(id);--> statement-breakpoint
ALTER TABLE `projects` ADD `coverage` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `projects` ADD `frequency` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `projects` ADD `allocatedHours` real;--> statement-breakpoint
CREATE INDEX `service_origin` ON `projects` (`originProject`);