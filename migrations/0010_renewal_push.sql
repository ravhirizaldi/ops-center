DROP TRIGGER queue_web_push;
--> statement-breakpoint
CREATE TRIGGER queue_web_push AFTER INSERT ON notifications WHEN NEW.kind!='renewals'
BEGIN
  UPDATE push_subscriptions SET pending=NEW.id, retryAt=0
  WHERE session IN (SELECT hash FROM sessions WHERE user=NEW.user);
END;
--> statement-breakpoint
CREATE TRIGGER queue_renewal_push AFTER INSERT ON notifications WHEN NEW.kind='renewals'
AND coalesce((SELECT value FROM app_settings WHERE key='renewalPush'),'true')='true'
BEGIN
  INSERT INTO push_deliveries(notification,endpoint)
  SELECT NEW.id,p.endpoint FROM push_subscriptions p JOIN sessions s ON s.hash=p.session
  WHERE s.user=NEW.user AND s.expires>unixepoch()*1000;
END;
--> statement-breakpoint
CREATE TRIGGER stop_renewal_push AFTER UPDATE ON renewals
WHEN NEW.end!=OLD.end OR NEW.deleted=1 OR NEW.status IN ('Archived','Cancelled')
BEGIN
  DELETE FROM push_deliveries WHERE notification IN
    (SELECT id FROM notifications WHERE kind='renewals' AND entity=NEW.id);
END;
