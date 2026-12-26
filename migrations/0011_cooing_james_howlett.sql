ALTER TABLE `daily_activities` ADD `event` text REFERENCES schedules(id);--> statement-breakpoint
ALTER TABLE `schedules` ADD `minutes` text DEFAULT '' NOT NULL;