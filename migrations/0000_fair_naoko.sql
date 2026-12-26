CREATE TABLE `activity_logs` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`entity` text NOT NULL,
	`createdAt` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`actor` text,
	`action` text NOT NULL,
	`before` text,
	`after` text,
	`private` integer DEFAULT false NOT NULL,
	FOREIGN KEY (`actor`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `history` ON `activity_logs` (`kind`,`entity`,`createdAt`);--> statement-breakpoint
CREATE INDEX `log` ON `activity_logs` (`private`,`createdAt`);--> statement-breakpoint
CREATE TABLE `attachments` (
	`id` text PRIMARY KEY NOT NULL,
	`task` text,
	`project` text,
	`user` text,
	`actor` text NOT NULL,
	`name` text NOT NULL,
	`mime` text NOT NULL,
	`size` integer NOT NULL,
	`createdAt` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`deleted` integer DEFAULT false NOT NULL,
	FOREIGN KEY (`task`) REFERENCES `tasks`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`project`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`user`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`actor`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `documents` ON `attachments` (`project`);--> statement-breakpoint
CREATE INDEX `files` ON `attachments` (`task`);--> statement-breakpoint
CREATE INDEX `avatars` ON `attachments` (`user`);--> statement-breakpoint
CREATE TABLE `availability` (
	`id` text PRIMARY KEY NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`archived` integer DEFAULT false NOT NULL,
	`start` text NOT NULL,
	`end` text NOT NULL,
	`member` text NOT NULL,
	`status` text NOT NULL,
	`project` text,
	`client` text DEFAULT '' NOT NULL,
	`location` text DEFAULT '' NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	FOREIGN KEY (`member`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`project`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `available` ON `availability` (`member`,`start`,`end`);--> statement-breakpoint
CREATE INDEX `onsite` ON `availability` (`project`);--> statement-breakpoint
CREATE TABLE `task_checklists` (
	`id` text PRIMARY KEY NOT NULL,
	`task` text NOT NULL,
	`label` text NOT NULL,
	`done` integer DEFAULT false NOT NULL,
	`position` integer NOT NULL,
	FOREIGN KEY (`task`) REFERENCES `tasks`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `steps` ON `task_checklists` (`task`,`position`);--> statement-breakpoint
CREATE TABLE `task_collaborators` (
	`task` text NOT NULL,
	`user` text NOT NULL,
	PRIMARY KEY(`task`, `user`),
	FOREIGN KEY (`task`) REFERENCES `tasks`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`user`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `collab` ON `task_collaborators` (`user`);--> statement-breakpoint
CREATE TABLE `task_comments` (
	`id` text PRIMARY KEY NOT NULL,
	`task` text,
	`project` text,
	`actor` text NOT NULL,
	`text` text NOT NULL,
	`createdAt` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`task`) REFERENCES `tasks`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`project`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`actor`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `thread` ON `task_comments` (`task`,`createdAt`);--> statement-breakpoint
CREATE INDEX `discussion` ON `task_comments` (`project`,`createdAt`);--> statement-breakpoint
CREATE TABLE `task_dependencies` (
	`task` text NOT NULL,
	`depends` text NOT NULL,
	PRIMARY KEY(`task`, `depends`),
	FOREIGN KEY (`task`) REFERENCES `tasks`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`depends`) REFERENCES `tasks`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `depends` ON `task_dependencies` (`depends`);--> statement-breakpoint
CREATE TABLE `login_windows` (
	`key` text PRIMARY KEY NOT NULL,
	`attempts` integer NOT NULL,
	`expires` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `project_members` (
	`project` text NOT NULL,
	`user` text NOT NULL,
	PRIMARY KEY(`project`, `user`),
	FOREIGN KEY (`project`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`user`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `member` ON `project_members` (`user`);--> statement-breakpoint
CREATE TABLE `milestones` (
	`id` text PRIMARY KEY NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`archived` integer DEFAULT false NOT NULL,
	`project` text NOT NULL,
	`title` text NOT NULL,
	`end` text NOT NULL,
	`status` text NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	FOREIGN KEY (`project`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `target` ON `milestones` (`project`,`end`);--> statement-breakpoint
CREATE TABLE `notifications` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`entity` text NOT NULL,
	`createdAt` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`user` text NOT NULL,
	`text` text NOT NULL,
	`seen` integer DEFAULT false NOT NULL,
	`dedup` text,
	FOREIGN KEY (`user`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `inbox` ON `notifications` (`user`,`seen`,`createdAt`);--> statement-breakpoint
CREATE UNIQUE INDEX `reminder` ON `notifications` (`dedup`);--> statement-breakpoint
CREATE TABLE `schedule_participants` (
	`schedule` text NOT NULL,
	`user` text NOT NULL,
	PRIMARY KEY(`schedule`, `user`),
	FOREIGN KEY (`schedule`) REFERENCES `schedules`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`user`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `participant` ON `schedule_participants` (`user`);--> statement-breakpoint
CREATE TABLE `projects` (
	`id` text PRIMARY KEY NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`archived` integer DEFAULT false NOT NULL,
	`start` text NOT NULL,
	`end` text NOT NULL,
	`actual` text,
	`priority` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`name` text NOT NULL,
	`code` text NOT NULL,
	`client` text DEFAULT '' NOT NULL,
	`owner` text NOT NULL,
	`status` text NOT NULL,
	FOREIGN KEY (`owner`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `projects_code_unique` ON `projects` (`code`);--> statement-breakpoint
CREATE INDEX `owner` ON `projects` (`owner`);--> statement-breakpoint
CREATE INDEX `project_status` ON `projects` (`status`,`end`);--> statement-breakpoint
CREATE INDEX `project_name` ON `projects` (`name`);--> statement-breakpoint
CREATE TABLE `schedules` (
	`id` text PRIMARY KEY NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`archived` integer DEFAULT false NOT NULL,
	`start` text NOT NULL,
	`end` text NOT NULL,
	`title` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`type` text NOT NULL,
	`status` text NOT NULL,
	`allDay` integer DEFAULT false NOT NULL,
	`location` text DEFAULT '' NOT NULL,
	`project` text,
	`task` text,
	`organizer` text NOT NULL,
	FOREIGN KEY (`project`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`task`) REFERENCES `tasks`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`organizer`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `agenda` ON `schedules` (`start`,`end`);--> statement-breakpoint
CREATE INDEX `org` ON `schedules` (`organizer`);--> statement-breakpoint
CREATE INDEX `event_project` ON `schedules` (`project`);--> statement-breakpoint
CREATE INDEX `event_task` ON `schedules` (`task`);--> statement-breakpoint
CREATE TABLE `sessions` (
	`hash` text PRIMARY KEY NOT NULL,
	`user` text NOT NULL,
	`expires` integer NOT NULL,
	FOREIGN KEY (`user`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `session_user` ON `sessions` (`user`);--> statement-breakpoint
CREATE INDEX `expiry` ON `sessions` (`expires`);--> statement-breakpoint
CREATE TABLE `app_settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL,
	`data_type` text NOT NULL,
	`category` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`is_public` integer DEFAULT false NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`updated_by` text,
	FOREIGN KEY (`updated_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `standby_assignments` (
	`id` text PRIMARY KEY NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`archived` integer DEFAULT false NOT NULL,
	`start` text NOT NULL,
	`end` text NOT NULL,
	`member` text NOT NULL,
	`backup` text,
	`creator` text NOT NULL,
	`category` text NOT NULL,
	`project` text,
	`area` text DEFAULT '' NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	FOREIGN KEY (`member`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`backup`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`creator`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`project`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `coverage` ON `standby_assignments` (`category`,`start`,`end`);--> statement-breakpoint
CREATE INDEX `primary_member` ON `standby_assignments` (`member`);--> statement-breakpoint
CREATE INDEX `backup` ON `standby_assignments` (`backup`);--> statement-breakpoint
CREATE INDEX `area` ON `standby_assignments` (`project`);--> statement-breakpoint
CREATE TABLE `tasks` (
	`id` text PRIMARY KEY NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`archived` integer DEFAULT false NOT NULL,
	`start` text NOT NULL,
	`end` text NOT NULL,
	`actual` text,
	`priority` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`title` text NOT NULL,
	`project` text,
	`creator` text NOT NULL,
	`assignee` text NOT NULL,
	`status` text NOT NULL,
	`estimated` real DEFAULT 0 NOT NULL,
	`spent` real DEFAULT 0 NOT NULL,
	`weight` real DEFAULT 1 NOT NULL,
	FOREIGN KEY (`project`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`creator`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`assignee`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `assigned` ON `tasks` (`assignee`,`status`);--> statement-breakpoint
CREATE INDEX `due` ON `tasks` (`end`,`status`);--> statement-breakpoint
CREATE INDEX `task_project` ON `tasks` (`project`);--> statement-breakpoint
CREATE INDEX `task_title` ON `tasks` (`title`);--> statement-breakpoint
CREATE INDEX `created` ON `tasks` (`creator`);--> statement-breakpoint
CREATE TABLE `teams` (
	`id` text PRIMARY KEY NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`archived` integer DEFAULT false NOT NULL,
	`name` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `teams_name_unique` ON `teams` (`name`);--> statement-breakpoint
CREATE TABLE `users` (
	`id` text PRIMARY KEY NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`username` text NOT NULL,
	`password` text NOT NULL,
	`name` text NOT NULL,
	`role` text NOT NULL,
	`active` integer DEFAULT true NOT NULL,
	`team` text,
	`position` text DEFAULT '' NOT NULL,
	`contact` text DEFAULT '' NOT NULL,
	FOREIGN KEY (`team`) REFERENCES `teams`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `users_username_unique` ON `users` (`username`);--> statement-breakpoint
CREATE INDEX `user_team` ON `users` (`team`);--> statement-breakpoint
CREATE INDEX `user_name` ON `users` (`name`);