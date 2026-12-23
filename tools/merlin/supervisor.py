"""Merlin's supervised worker: polls the private mailbox for a few fixed task types, runs them locally and acknowledges each one.
No shell, no arbitrary arguments: a command must match COMMAND exactly and come from the repository owner's account.
launchd restarts it; a watchdog ends it if it hangs; unfinished jobs are picked up again."""
import argparse, fcntl, json, os, pathlib, re, shutil, socket, subprocess, sys, threading, time
import assets
import prepare
from jobs import Queue

REPO, ISSUE, OWNER, AGENT = 'nicholasdenmon08-ux/iron-oath-dev-mailbox', '14', 'nicholasdenmon08-ux', 'merlin'
COMMAND = re.compile(r'MERLIN-TASK (inventory|inspect|classify|manifest|prepare|health)(?: (optimized|library-127|all))?')
POLL, HANG = 60, 1800
TYPES = ('inventory', 'inspect', 'classify', 'manifest', 'prepare', 'health')
# Existing launchd jobs only, started (never restarted) when their own check says they are down.
SERVICES = {'com.merlin.mcp': ('port', 8767), 'com.merlin.media': ('port', 8766), 'com.merlin.tunnel': ('process', 'tunnel-client run --profile-dir')}


KEYCHAIN = ('merlin', 'iron-oath-merlin-mailbox')


def keychain_token():
    r = subprocess.run(['/usr/bin/security', 'find-generic-password', '-a', KEYCHAIN[0], '-s', KEYCHAIN[1], '-w'], capture_output=True, text=True, timeout=60)
    return r.stdout.strip() if r.returncode == 0 else ''


def own_environment(token, config):
    """gh sees only the mailbox token: an empty config directory means it can never fall back to the owner's wider login."""
    if not token.startswith('github_pat_'):
        raise ValueError('a fine-grained token limited to the mailbox repository is required')
    env = {k: v for k, v in os.environ.items() if k not in ('GH_TOKEN', 'GITHUB_TOKEN', 'GH_ENTERPRISE_TOKEN', 'GH_HOST')}
    return {**env, 'GH_TOKEN': token, 'GH_CONFIG_DIR': str(config), 'GH_PROMPT_DISABLED': '1'}


class GitHub:
    def __init__(self, gh, env=None):
        self.gh, self.env = gh, env

    def run(self, *args):
        return subprocess.run([self.gh, *args], check=True, capture_output=True, text=True, timeout=120, env=self.env).stdout

    def comments(self, since):
        pages = json.loads(self.run('api', f'repos/{REPO}/issues/{ISSUE}/comments?per_page=100&since={since}', '--paginate', '--slurp'))
        return [{'id': c['id'], 'login': c['user']['login'], 'body': c['body'], 'created': c['created_at']} for page in pages for c in page]

    def post(self, body):
        self.run('api', f'repos/{REPO}/issues/{ISSUE}/comments', '-f', 'body=' + body)


def up(kind, what):
    if kind == 'port':
        with socket.socket() as s:
            s.settimeout(2)
            return s.connect_ex(('127.0.0.1', what)) == 0
    return subprocess.run(['/usr/bin/pgrep', '-f', what], capture_output=True).returncode == 0


def iso(t):
    return time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime(t))


class Worker:
    def __init__(self, state, root, mailbox, backups, clock=time.time, services=None, allow=()):
        self.allow = frozenset(allow)  # nothing runs that the service configuration does not name
        self.state, self.root, self.mailbox, self.backups, self.clock = state, root, mailbox, backups, clock
        state.mkdir(parents=True, exist_ok=True)
        self.queue = Queue(state / 'queue.sqlite3', clock)
        self.services = services
        self.alive = clock()
        if self.queue.get('since') is None:  # history before installation is never replayed
            self.queue.put('since', iso(clock()))

    def beat(self, jid=None):
        self.alive = self.clock()
        (self.state / 'heartbeat').write_text(str(self.alive))
        if jid:
            self.queue.beat(jid)

    def poll(self):
        start = iso(self.clock() - 120)  # overlap: the job id stops a message being queued twice
        for c in self.mailbox.comments(self.queue.get('since')):
            m = COMMAND.fullmatch(c['body'].strip())
            if m and m[1] in self.allow and c['login'] == OWNER and c['created'] >= self.queue.get('installed', ''):
                self.queue.add(f"gh{c['id']}", AGENT, m[1], m[2] or 'optimized')
        self.queue.put('since', start)

    def message(self, job, phase):
        marker = f"<!-- merlin:{job['id']}:{phase} -->"
        head = f"{marker}\n*From Merlin worker (automated, model-free).* `{job['id']}` {job['type']} {job['scope']}: "
        if phase == 'receipt':
            return marker, head + 'received and queued.'
        if phase == 'started':
            return marker, head + 'execution started.'
        if job['state'] == 'failed':
            return marker, head + f"FAILED after {job['attempts']} attempts. {job['error']}"
        return marker, head + 'completed.\n```json\n' + json.dumps(json.loads(job['result']), indent=1) + '\n```'

    def send(self):
        """A marker in each message lets a restart see what was already posted, so nothing is posted twice."""
        owed = self.queue.unsent()
        if not owed:
            return
        posted = [c['body'] for c in self.mailbox.comments(iso(min(j['received'] for j, _ in owed) - 3600))]
        for job, phase in owed:
            marker, body = self.message(job, phase)
            if not any(b.startswith(marker) for b in posted):
                self.mailbox.post(body)
            self.queue.mark(job['id'], phase)

    def backup(self, folder, beat=lambda: None):
        report = {}
        for name, base in self.backups.items():
            try:
                if not base.parent.is_dir():
                    raise OSError('destination is not mounted')
                target = base / folder.name
                target.mkdir(parents=True, exist_ok=True)
                for source in sorted(folder.iterdir()):
                    beat()
                    shutil.copyfile(source, target / source.name)
                    if assets.sha256(target / source.name) != assets.sha256(source):
                        raise OSError('checksum mismatch')
                report[name] = f'{len(list(folder.iterdir()))} files, checksums match'
            except OSError as e:
                report[name] = f'FAILED: {e.strerror or e}'
        return report

    def execute(self, job):
        if job['type'] == 'health':
            return {'services': {label: 'up' if up(*check) else 'down' for label, check in SERVICES.items()}, 'freeGB': shutil.disk_usage(self.state).free // 10 ** 9}
        beat = lambda: self.beat(job['id'])
        out = self.state / 'out' / job['id']
        out.mkdir(parents=True, exist_ok=True)
        if job['type'] == 'prepare':
            records, summary = prepare.build(self.root, job['scope'], out, beat)
        else:
            records, summary = assets.build(self.root, job['scope'], job['type'], beat)
        data = json.dumps(records, indent=1, sort_keys=True)
        for name, text in (('manifest.json', data), ('summary.json', json.dumps(summary, indent=1, sort_keys=True))):
            (out / (name + '.tmp')).write_text(text)
            os.replace(out / (name + '.tmp'), out / name)
        summary['manifestSha256'] = assets.sha256(out / 'manifest.json')
        (out / 'SHA256SUMS').write_text(''.join(f'{assets.sha256(out / n)}  {n}\n' for n in sorted(p.name for p in out.iterdir() if p.suffix in ('.json', '.glb'))))
        summary['backups'] = self.backup(out, beat)
        summary['manifest'] = str(out / 'manifest.json').replace(str(pathlib.Path.home()), '~')
        return summary

    def work(self):
        job = self.queue.claim(AGENT)
        if not job:
            return False
        try:
            self.send()  # receipt and execution acknowledgments go out before the work, when the network allows
        except (OSError, subprocess.SubprocessError, ValueError) as e:
            print('mailbox unavailable:', type(e).__name__, flush=True)
        try:
            self.queue.done(job['id'], self.execute(job))
        except Exception as e:  # any failure is recorded and retried with backoff; the worker carries on
            self.queue.fail(job['id'], f'{type(e).__name__}: {e}'.replace(str(pathlib.Path.home()), '~')[:300])
        return True

    def keep_services(self):
        for label, check in (self.services or {}).items():
            last = float(self.queue.get('kick:' + label, 0))
            if not up(*check) and self.clock() - last > 900:
                print('starting', label, flush=True)
                subprocess.run(['/bin/launchctl', 'kickstart', f'gui/{os.getuid()}/{label}'], capture_output=True, timeout=60)
                self.queue.put('kick:' + label, str(self.clock()))

    def cycle(self):
        """One pass. Returns False when the mailbox could not be reached; queued work runs either way."""
        self.beat()
        reached = True
        try:
            self.poll()
        except (OSError, subprocess.SubprocessError, ValueError, KeyError) as e:
            reached = False
            print('mailbox unavailable:', type(e).__name__, flush=True)
        while self.work():
            self.beat()
        try:
            self.send()
        except (OSError, subprocess.SubprocessError, ValueError) as e:
            reached = False
            print('mailbox unavailable:', type(e).__name__, flush=True)
        self.keep_services()
        return reached


def main():
    home = pathlib.Path.home()
    p = argparse.ArgumentParser()
    p.add_argument('--state', type=pathlib.Path, default=home / '.local/state/merlin-queue')
    p.add_argument('--root', type=pathlib.Path, default=home / 'Movies/Merlin Studios/Inbox')
    p.add_argument('--gh', default='/opt/homebrew/bin/gh')
    p.add_argument('--isolated', action='store_true', help='testing: no backups outside the state folder and no service starts')
    p.add_argument('--allow', default='', help='comma-separated job types this worker may run: ' + ','.join(TYPES))
    p.add_argument('--recover-services', action='store_true', help='also start com.merlin.mcp, media and tunnel when they are down')
    a = p.parse_args()
    allow = [t for t in a.allow.split(',') if t]
    if not allow or set(allow) - set(TYPES):
        sys.exit('--allow must name job types from ' + ','.join(TYPES))
    a.state.mkdir(parents=True, exist_ok=True)
    lock = (a.state / 'lock').open('w')
    try:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except OSError:
        sys.exit('another Merlin queue worker is running')
    backups = {'seagate': pathlib.Path('/Volumes/Seagate Backup Plus Drive/Iron Oath/Merlin-Manifests'),
               'icloud': home / 'Library/Mobile Documents/com~apple~CloudDocs/Iron Oath/Merlin-Manifests'}
    if a.isolated:
        backups = {'local': a.state / 'backup'}
    env = None
    if not a.isolated:
        config = a.state / 'gh'
        config.mkdir(mode=0o700, exist_ok=True)
        try:
            env = own_environment(keychain_token(), config)
        except ValueError as e:
            print('not starting:', e, flush=True)
            time.sleep(300)  # launchd tries again; no mailbox is read without the restricted token
            sys.exit(78)
    w = Worker(a.state, a.root, GitHub(a.gh, env), backups, services=SERVICES if a.recover_services and not a.isolated else None, allow=allow)
    if w.queue.get('installed') is None:
        w.queue.put('installed', iso(time.time()))
    print('recovered', w.queue.recover(AGENT), flush=True)  # the lock proves no other worker owns a running job

    def watchdog():
        while True:
            time.sleep(60)
            if time.time() - w.alive > HANG:
                os._exit(70)  # launchd starts a fresh process, which recovers the job

    threading.Thread(target=watchdog, daemon=True).start()
    delay = POLL
    while not (a.state / 'STOP').exists():
        delay = POLL if w.cycle() else min(900, delay * 2)
        time.sleep(delay)


if __name__ == '__main__':
    main()
