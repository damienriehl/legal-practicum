CREATE TABLE IF NOT EXISTS budget (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  day TEXT NOT NULL,
  public_cents INTEGER NOT NULL,
  demo_cents INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  sid TEXT PRIMARY KEY,
  day TEXT NOT NULL,
  turns INTEGER NOT NULL,
  last_turn_id TEXT,
  last_reserve INTEGER NOT NULL DEFAULT 0,
  last_pool TEXT,
  last_result TEXT
);
CREATE TABLE IF NOT EXISTS persona_turns (
  sid TEXT NOT NULL,
  persona_id TEXT NOT NULL,
  day TEXT NOT NULL,
  turns INTEGER NOT NULL,
  PRIMARY KEY (sid, persona_id)
);
CREATE TABLE IF NOT EXISTS mints (day TEXT PRIMARY KEY, count INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS ip_mints (
  iphash TEXT NOT NULL,
  day TEXT NOT NULL,
  count INTEGER NOT NULL,
  PRIMARY KEY (iphash, day)
);
CREATE TABLE IF NOT EXISTS one_shot_reservations (
  id TEXT PRIMARY KEY,
  day TEXT NOT NULL,
  pool TEXT NOT NULL,
  reserve_cents INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS one_shot_settlements (
  id TEXT PRIMARY KEY,
  day TEXT NOT NULL,
  pool TEXT NOT NULL,
  reserve_cents INTEGER NOT NULL,
  actual_cents INTEGER NOT NULL
);
CREATE TRIGGER IF NOT EXISTS one_shot_reserve_budget
AFTER INSERT ON one_shot_reservations
BEGIN
  UPDATE budget SET
    public_cents = public_cents + CASE WHEN NEW.pool = 'demo' THEN 0 ELSE NEW.reserve_cents END,
    demo_cents = demo_cents + CASE WHEN NEW.pool = 'demo' THEN NEW.reserve_cents ELSE 0 END
  WHERE id = 1;
END;
CREATE TRIGGER IF NOT EXISTS one_shot_settle_budget
AFTER INSERT ON one_shot_settlements
BEGIN
  UPDATE budget SET
    public_cents = MAX(0, public_cents + CASE
      WHEN NEW.pool = 'demo' THEN 0 ELSE NEW.actual_cents - NEW.reserve_cents END),
    demo_cents = MAX(0, demo_cents + CASE
      WHEN NEW.pool = 'demo' THEN NEW.actual_cents - NEW.reserve_cents ELSE 0 END)
  WHERE id = 1;
  DELETE FROM one_shot_reservations WHERE id = NEW.id;
END;
CREATE TABLE IF NOT EXISTS assessment_requests (
  sid TEXT PRIMARY KEY,
  day TEXT NOT NULL,
  count INTEGER NOT NULL
);
