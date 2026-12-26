CREATE TRIGGER acyclic BEFORE INSERT ON task_dependencies BEGIN
 SELECT RAISE(ABORT,'Circular dependency') WHERE EXISTS (
  WITH RECURSIVE ancestors(id) AS (
   SELECT NEW.depends UNION SELECT d.depends FROM task_dependencies d JOIN ancestors a ON d.task=a.id
  ) SELECT 1 FROM ancestors WHERE id=NEW.task
 );
END;
--> statement-breakpoint
CREATE TRIGGER insert_availability BEFORE INSERT ON availability WHEN NEW.archived=0 BEGIN
 SELECT RAISE(ABORT,'Overlapping availability') WHERE
 COALESCE((SELECT value FROM app_settings WHERE key='allowOverlaps'),'false')!='true' AND
 EXISTS(SELECT 1 FROM availability WHERE member=NEW.member AND archived=0 AND start<NEW.end AND end>NEW.start AND id!=NEW.id);
END;
--> statement-breakpoint
CREATE TRIGGER update_availability BEFORE UPDATE ON availability WHEN NEW.archived=0 BEGIN
 SELECT RAISE(ABORT,'Overlapping availability') WHERE
 COALESCE((SELECT value FROM app_settings WHERE key='allowOverlaps'),'false')!='true' AND
 EXISTS(SELECT 1 FROM availability WHERE member=NEW.member AND archived=0 AND start<NEW.end AND end>NEW.start AND id!=NEW.id);
END;
--> statement-breakpoint
CREATE TRIGGER last_admin BEFORE UPDATE ON users WHEN OLD.role='Administrator' AND OLD.active=1 AND (NEW.active=0 OR NEW.role!='Administrator') BEGIN
 SELECT RAISE(ABORT,'Last administrator') WHERE NOT EXISTS(SELECT 1 FROM users WHERE role='Administrator' AND active=1 AND id!=OLD.id);
END;
