ALTER TABLE `alert_sources` ADD `checkUrl` text;--> statement-breakpoint
ALTER TABLE `alert_sources` ADD `checkSeverity` text;--> statement-breakpoint
ALTER TABLE `alert_sources` ADD `nextCheck` integer;--> statement-breakpoint
ALTER TABLE `alert_sources` ADD `checkedAt` text;--> statement-breakpoint
ALTER TABLE `alert_sources` ADD `result` text;--> statement-breakpoint
CREATE INDEX `sources_due` ON `alert_sources` (`nextCheck`);