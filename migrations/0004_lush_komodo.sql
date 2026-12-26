CREATE TABLE `daily_reports` (
	`date` text NOT NULL,
	`member` text NOT NULL,
	`version` integer NOT NULL,
	`submittedAt` text,
	`reviewedAt` text,
	`reviewer` text,
	PRIMARY KEY(`date`, `member`),
	FOREIGN KEY (`member`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`reviewer`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
