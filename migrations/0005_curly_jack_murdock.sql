CREATE TABLE `clients` (
	`id` text PRIMARY KEY NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`archived` integer DEFAULT false NOT NULL,
	`name` text NOT NULL,
	`contactPerson` text DEFAULT '' NOT NULL,
	`phone` text DEFAULT '' NOT NULL,
	`email` text DEFAULT '' NOT NULL,
	`address` text DEFAULT '' NOT NULL,
	`notes` text DEFAULT '' NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `client_name` ON `clients` (lower("name"));--> statement-breakpoint
CREATE TABLE `upstreams` (
	`id` text PRIMARY KEY NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`archived` integer DEFAULT false NOT NULL,
	`name` text NOT NULL,
	`contactPerson` text DEFAULT '' NOT NULL,
	`phone` text DEFAULT '' NOT NULL,
	`email` text DEFAULT '' NOT NULL,
	`address` text DEFAULT '' NOT NULL,
	`notes` text DEFAULT '' NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `upstream_name` ON `upstreams` (lower("name"));--> statement-breakpoint
ALTER TABLE `projects` ADD `clientId` text REFERENCES clients(id);--> statement-breakpoint
ALTER TABLE `projects` ADD `salesChannel` text;--> statement-breakpoint
ALTER TABLE `projects` ADD `upstreamId` text REFERENCES upstreams(id);--> statement-breakpoint
CREATE INDEX `project_client` ON `projects` (`clientId`);--> statement-breakpoint
CREATE INDEX `project_upstream` ON `projects` (`upstreamId`);--> statement-breakpoint
INSERT INTO clients(id, name)
SELECT lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)),2) ||
  '-a' || substr(hex(randomblob(2)),2) || '-' || hex(randomblob(6))), min(trim(client))
FROM projects WHERE trim(client) <> '' GROUP BY lower(trim(client));--> statement-breakpoint
UPDATE projects SET clientId=(SELECT id FROM clients WHERE lower(name)=lower(trim(projects.client)))
WHERE trim(client) <> '';
