-- A wake-up only asks the phone to re-read its signed pager snapshot.
CREATE TRIGGER android_wake AFTER INSERT ON notifications
BEGIN
  UPDATE android_push SET pending=NEW.id, retryAt=0
  WHERE session IN (SELECT hash FROM sessions WHERE user=NEW.user AND androidKey IS NOT NULL)
    AND (NEW.kind='alerts' OR NOT EXISTS (
      SELECT 1 FROM notifications WHERE id=android_push.pending AND kind='alerts'
    ));
END;
