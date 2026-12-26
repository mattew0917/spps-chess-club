import { schoolGrades } from '../lib/club.ts'

// Each deployment can provision a new database. Schema creation is idempotent.
const watched = [
  "INSERT ON players WHEN NEW.membership='active'",
  "UPDATE ON players WHEN NEW.membership='active' OR OLD.membership='active'",
  'INSERT ON profiles',
  'UPDATE ON profiles',
  'INSERT ON grades',
  'UPDATE ON grades',
  'INSERT ON assignments',
  'UPDATE ON assignments',
  'DELETE ON assignments',
  'INSERT ON invites',
  'DELETE ON invites',
  'INSERT ON club_admins',
  'DELETE ON club_admins',
  'UPDATE ON club_about',
  'INSERT ON tournaments',
  'UPDATE ON tournaments',
  'DELETE ON tournaments',
]
export const schema = `CREATE TABLE IF NOT EXISTS players (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  identity TEXT NOT NULL UNIQUE,
  admin INTEGER NOT NULL DEFAULT 0,
  handle TEXT UNIQUE COLLATE NOCASE,
  rapid INTEGER,
  blitz INTEGER,
  bullet INTEGER,
  daily INTEGER,
  joined INTEGER,
  synced INTEGER,
  months TEXT DEFAULT '[]',
  imported TEXT DEFAULT '[]',
  nickname TEXT,
  membership TEXT NOT NULL DEFAULT 'guest',
  requested INTEGER,
  attempts INTEGER NOT NULL DEFAULT 0,
  attempt_at INTEGER
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS club_admin ON players (admin) WHERE admin=1;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS club_admins (
 player INTEGER PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS club_about (
 id INTEGER PRIMARY KEY CHECK (id=1),
 version INTEGER NOT NULL DEFAULT 0,
 title TEXT NOT NULL DEFAULT '',
 intro TEXT NOT NULL DEFAULT '',
 body TEXT NOT NULL DEFAULT ''
);
--> statement-breakpoint
INSERT OR IGNORE INTO club_about(id) VALUES(1);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS assignments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  notes TEXT NOT NULL,
  mode TEXT NOT NULL,
  target INTEGER NOT NULL,
  start INTEGER NOT NULL,
  due INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS assignment_recipients (
  assignment INTEGER PRIMARY KEY REFERENCES assignments(id) ON DELETE CASCADE,
  assignee INTEGER NOT NULL REFERENCES players(id) ON DELETE RESTRICT
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS coaching_usage (
 player INTEGER PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
 day TEXT NOT NULL,
 used INTEGER NOT NULL,
 last INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS games (
  owner INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  handle TEXT NOT NULL COLLATE NOCASE,
  game_id TEXT NOT NULL,
  pgn TEXT NOT NULL,
  opponent TEXT NOT NULL,
  color TEXT NOT NULL,
  mode TEXT NOT NULL,
  clock TEXT NOT NULL,
  rating INTEGER,
  result TEXT NOT NULL,
  ended INTEGER NOT NULL,
  PRIMARY KEY(owner,game_id)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS player_games ON games(owner,ended DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS profiles (
 player INTEGER PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
 bio TEXT NOT NULL,
 avatar TEXT NOT NULL,
 favorite TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS profile_photos (
 player INTEGER PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
 version TEXT NOT NULL,
 jpeg TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS feedback (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 author INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
 handle TEXT,
 category TEXT NOT NULL,
 message TEXT NOT NULL,
 created INTEGER NOT NULL,
 sent INTEGER
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS feedback_author_date ON feedback(author, created DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS feedback_receipts (
 feedback_id INTEGER PRIMARY KEY REFERENCES feedback(id) ON DELETE CASCADE,
 provider_id TEXT NOT NULL,
 recipient_hint TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS mail_test (
 id INTEGER PRIMARY KEY CHECK (id=1),
 requested INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS invites (
 id INTEGER PRIMARY KEY CHECK (id=1),
 digest TEXT NOT NULL,
 expires INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS grades (
 player INTEGER PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
 grade INTEGER NOT NULL CHECK(grade IN (${schoolGrades.join(',')}))
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS tournaments (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 title TEXT NOT NULL,
 mode TEXT NOT NULL,
 guests INTEGER NOT NULL,
 status TEXT NOT NULL,
 created INTEGER NOT NULL,
 finished INTEGER,
 version INTEGER NOT NULL DEFAULT 1,
 data TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS club_version (
 id INTEGER PRIMARY KEY CHECK (id=1),
 revision INTEGER NOT NULL
);
--> statement-breakpoint
INSERT OR IGNORE INTO club_version VALUES(1,1);
${watched
  .map(
    (event) => `--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS club_${event.split(' ').slice(0, 3).join('_')} AFTER ${event}
BEGIN UPDATE club_version SET revision=revision+1 WHERE id=1; END;`,
  )
  .join('\n')}
`
let ready: Promise<unknown> | null = null
export async function initialize(db: D1Database) {
  if (!ready)
    ready = db
      .batch(schema.split('--> statement-breakpoint').map((s) => db.prepare(s.trim())))
      .catch((e) => {
        ready = null
        throw e
      })
  await ready
}
