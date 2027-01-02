CREATE TABLE `duty_tasks` (
	`duty` text NOT NULL,
	`date` text NOT NULL,
	`task` text NOT NULL,
	PRIMARY KEY(`duty`, `date`),
	FOREIGN KEY (`task`) REFERENCES `tasks`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `duty_tasks_task_unique` ON `duty_tasks` (`task`);--> statement-breakpoint
CREATE TABLE `team_work` (
	`id` text PRIMARY KEY NOT NULL,
	`task` text NOT NULL,
	`member` text NOT NULL,
	`date` text NOT NULL,
	`title` text NOT NULL,
	`startTime` text DEFAULT '' NOT NULL,
	`endTime` text DEFAULT '' NOT NULL,
	`onsite` integer DEFAULT false NOT NULL,
	`sender` text NOT NULL,
	FOREIGN KEY (`task`) REFERENCES `tasks`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`member`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`sender`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `team_work_day` ON `team_work` (`task`,`member`,`date`);