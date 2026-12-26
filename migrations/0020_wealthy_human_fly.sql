ALTER TABLE `clients` ADD `logo` text REFERENCES attachments(id);--> statement-breakpoint
ALTER TABLE `clients` ADD `promotedTo` text REFERENCES upstreams(id);--> statement-breakpoint
ALTER TABLE `upstreams` ADD `logo` text REFERENCES attachments(id);