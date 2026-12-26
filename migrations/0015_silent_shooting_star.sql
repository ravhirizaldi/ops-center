CREATE TABLE `document_versions` (
	`attachment` text NOT NULL,
	`version` integer NOT NULL,
	`objectKey` text NOT NULL,
	`snapshot` text NOT NULL,
	PRIMARY KEY(`attachment`, `version`),
	FOREIGN KEY (`attachment`) REFERENCES `attachments`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `revision_object` ON `document_versions` (`objectKey`);--> statement-breakpoint
ALTER TABLE `attachments` ADD `updatedBy` text REFERENCES users(id);