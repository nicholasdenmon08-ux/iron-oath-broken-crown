"""Durable per-agent job queue on SQLite. A job's id is its mailbox message id, so a message is queued once however often it is read."""
import json, sqlite3, time

MAX_ATTEMPTS = 5
PHASES = ('receipt', 'started', 'result')


class Queue:
    def __init__(self, path, clock=time.time):
        self.clock = clock
        self.db = sqlite3.connect(path, timeout=30, isolation_level=None)
        self.db.row_factory = sqlite3.Row
        self.db.execute('PRAGMA journal_mode=WAL')
        self.db.execute('PRAGMA synchronous=FULL')
        self.db.executescript("""CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY, agent TEXT, type TEXT, scope TEXT, state TEXT, attempts INTEGER DEFAULT 0,
          next_try REAL DEFAULT 0, received REAL, heartbeat REAL, finished REAL, result TEXT, error TEXT, sent TEXT DEFAULT '[]');
          CREATE TABLE IF NOT EXISTS meta(key TEXT PRIMARY KEY, value TEXT);""")

    def get(self, key, default=None):
        row = self.db.execute('SELECT value FROM meta WHERE key=?', (key,)).fetchone()
        return row['value'] if row else default

    def put(self, key, value):
        self.db.execute('INSERT INTO meta VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', (key, value))

    def add(self, jid, agent, kind, scope):
        return self.db.execute("INSERT OR IGNORE INTO jobs(id,agent,type,scope,state,received) VALUES(?,?,?,?,'queued',?)", (jid, agent, kind, scope, self.clock())).rowcount == 1

    def job(self, jid):
        return self.db.execute('SELECT * FROM jobs WHERE id=?', (jid,)).fetchone()

    def claim(self, agent):
        row = self.db.execute("SELECT * FROM jobs WHERE agent=? AND state='queued' AND next_try<=? ORDER BY received, id LIMIT 1", (agent, self.clock())).fetchone()
        if not row:
            return None
        self.db.execute("UPDATE jobs SET state='running', attempts=attempts+1, heartbeat=? WHERE id=? AND state='queued'", (self.clock(), row['id']))
        return self.job(row['id'])

    def beat(self, jid):
        self.db.execute('UPDATE jobs SET heartbeat=? WHERE id=?', (self.clock(), jid))

    def done(self, jid, result):
        self.db.execute("UPDATE jobs SET state='done', finished=?, result=?, error=NULL WHERE id=?", (self.clock(), json.dumps(result), jid))

    def fail(self, jid, error):
        attempts = self.job(jid)['attempts']
        if attempts >= MAX_ATTEMPTS:
            self.db.execute("UPDATE jobs SET state='failed', finished=?, error=? WHERE id=?", (self.clock(), error, jid))
        else:
            self.db.execute("UPDATE jobs SET state='queued', next_try=?, error=? WHERE id=?", (self.clock() + min(3600, 60 * 2 ** (attempts - 1)), error, jid))

    def recover(self, agent, older_than=0):
        """Running jobs whose worker stopped beating go back to the queue; one that has used all its attempts is failed."""
        stale = self.db.execute("SELECT id FROM jobs WHERE agent=? AND state='running' AND heartbeat<=?", (agent, self.clock() - older_than)).fetchall()
        for row in stale:
            self.fail(row['id'], 'worker stopped before finishing')
        return [r['id'] for r in stale]

    def unsent(self):
        """Acknowledgments and results still owed to the mailbox, oldest job first."""
        owed = []
        for j in self.db.execute('SELECT * FROM jobs ORDER BY received, id'):
            sent = json.loads(j['sent'])
            due = ['receipt'] + (['started'] if j['attempts'] else []) + (['result'] if j['state'] in ('done', 'failed') else [])
            owed += [(j, phase) for phase in due if phase not in sent]
        return owed

    def mark(self, jid, phase):
        sent = json.loads(self.job(jid)['sent'])
        self.db.execute('UPDATE jobs SET sent=? WHERE id=?', (json.dumps(sorted(set(sent + [phase]))), jid))
