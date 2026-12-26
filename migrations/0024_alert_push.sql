DROP TRIGGER queue_web_push;
--> statement-breakpoint
CREATE TRIGGER queue_web_push AFTER INSERT ON notifications WHEN NEW.kind NOT IN ('renewals','alerts')
BEGIN
  UPDATE push_subscriptions SET pending=NEW.id, retryAt=0
  WHERE session IN (SELECT hash FROM sessions WHERE user=NEW.user);
END;
--> statement-breakpoint
CREATE TRIGGER queue_alert_push AFTER INSERT ON notifications WHEN NEW.kind='alerts'
BEGIN
  INSERT INTO push_deliveries(notification,endpoint)
  SELECT NEW.id,p.endpoint FROM push_subscriptions p JOIN sessions s ON s.hash=p.session
  WHERE s.user=NEW.user AND s.expires>unixepoch()*1000;
END;
--> statement-breakpoint
CREATE TRIGGER stop_alert_pages AFTER UPDATE OF acknowledgedAt,recoveredAt ON alerts
WHEN NEW.acknowledgedAt IS NOT NULL OR NEW.recoveredAt IS NOT NULL
BEGIN
  DELETE FROM push_deliveries WHERE notification IN
    (SELECT id FROM notifications WHERE kind='alerts' AND entity=NEW.id);
  DELETE FROM alert_mail WHERE alert=NEW.id;
END;
