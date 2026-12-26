CREATE TRIGGER queue_web_push AFTER INSERT ON notifications
BEGIN
  UPDATE push_subscriptions SET pending=NEW.id, retryAt=0
  WHERE session IN (SELECT hash FROM sessions WHERE user=NEW.user);
END;
