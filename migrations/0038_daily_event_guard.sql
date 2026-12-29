-- Preserve historical split logs while preventing new duplicate confirmations.
CREATE TRIGGER daily_event_insert BEFORE INSERT ON daily_activities
WHEN NEW.event IS NOT NULL AND NEW.archived=0 AND EXISTS (
  SELECT 1 FROM daily_activities WHERE event=NEW.event AND member=NEW.member AND date=NEW.date AND archived=0
)
BEGIN
  SELECT RAISE(ABORT, 'Event already logged for this day');
END;
--> statement-breakpoint
CREATE TRIGGER daily_event_update BEFORE UPDATE OF event,member,date,archived ON daily_activities
WHEN NEW.event IS NOT NULL AND NEW.archived=0
AND (NEW.event IS NOT OLD.event OR NEW.member<>OLD.member OR NEW.date<>OLD.date OR OLD.archived=1)
AND EXISTS (
  SELECT 1 FROM daily_activities WHERE event=NEW.event AND member=NEW.member AND date=NEW.date AND archived=0 AND id<>NEW.id
)
BEGIN
  SELECT RAISE(ABORT, 'Event already logged for this day');
END;
