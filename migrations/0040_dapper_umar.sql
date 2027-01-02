CREATE TABLE `phones` (
	`id` text PRIMARY KEY NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`user` text NOT NULL,
	`identity` text NOT NULL,
	`model` text DEFAULT '' NOT NULL,
	`platform` text DEFAULT '' NOT NULL,
	`patch` text DEFAULT '' NOT NULL,
	`build` text DEFAULT '' NOT NULL,
	`issues` text DEFAULT '' NOT NULL,
	`reason` text DEFAULT '' NOT NULL,
	`state` text NOT NULL,
	`until` integer,
	`createdAt` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`lastSeen` integer,
	`health` text,
	`command` text,
	FOREIGN KEY (`user`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `phone_owner` ON `phones` (`user`,`identity`);--> statement-breakpoint
ALTER TABLE `sessions` ADD `phone` text REFERENCES phones(id);--> statement-breakpoint
ALTER TABLE `sessions` ADD `pagerOnly` integer DEFAULT false NOT NULL;--> statement-breakpoint
INSERT INTO phones(id,user,identity,model,state)
SELECT lower(hex(randomblob(16))),user,androidKey,'Android · legacy enrollment','Trusted'
FROM sessions WHERE androidKey IS NOT NULL GROUP BY user,androidKey;--> statement-breakpoint
UPDATE sessions SET phone=(SELECT id FROM phones WHERE phones.user=sessions.user AND phones.identity=sessions.androidKey)
WHERE androidKey IS NOT NULL;
