ALTER TABLE `attachments` ADD `title` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `attachments` ADD `category` text DEFAULT 'Other' NOT NULL;--> statement-breakpoint
ALTER TABLE `attachments` ADD `description` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `attachments` ADD `updatedAt` text;--> statement-breakpoint
ALTER TABLE `attachments` ADD `objectKey` text;--> statement-breakpoint
ALTER TABLE `attachments` ADD `version` integer DEFAULT 1 NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `attachment_key` ON `attachments` (`objectKey`);--> statement-breakpoint
CREATE INDEX `document_category` ON `attachments` (`project`,`deleted`,`category`);--> statement-breakpoint
ALTER TABLE `projects` ADD `projectType` text DEFAULT 'Other' NOT NULL;--> statement-breakpoint
ALTER TABLE `projects` ADD `deliveryModel` text DEFAULT 'Project-based' NOT NULL;--> statement-breakpoint
ALTER TABLE `projects` ADD `contractStart` text;--> statement-breakpoint
ALTER TABLE `projects` ADD `contractEnd` text;--> statement-breakpoint
CREATE INDEX `contract_expiry` ON `projects` (`contractEnd`);--> statement-breakpoint
UPDATE attachments SET title=name, updatedAt=createdAt WHERE project IS NOT NULL;--> statement-breakpoint
INSERT OR IGNORE INTO app_settings(key,value,data_type,category,description) VALUES
('projectTypes','["Application Development","Application Maintenance","IT Managed Services","Service Desk","Network Services","Infrastructure Services","Technical Support","System Implementation","Consulting","Other"]','array','Operations','Available project types'),
('documentCategories','["Contract","Proposal","Statement of Work (SOW)","Purchase Order (PO)","Service Level Agreement (SLA)","Technical Documentation","Implementation Report","Maintenance Report","Meeting Minutes","Acceptance Document","Other"]','array','Operations','Project document categories'),
('contractExpiryDays','30','number','Operations','Days of advance notice before contract expiry');
