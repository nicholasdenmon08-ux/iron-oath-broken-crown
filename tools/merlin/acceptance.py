"""Real launchd, fake mailbox: kill the watcher and check it returns, finishes and acknowledges once. Loads a test job and removes it."""
import json, os, pathlib, plistlib, signal, subprocess, sys, tempfile, time

HERE = pathlib.Path(__file__).resolve().parent
LABEL, DOMAIN = 'com.merlin.queue-acceptance', f'gui/{os.getuid()}'
FAKE = '''#!%s
import json, pathlib, sys
box = pathlib.Path(__file__).with_name('mailbox.json'); items = json.loads(box.read_text())
if '-f' in sys.argv:
    items.append({'id': 1000 + len(items), 'user': {'login': 'nicholasdenmon08-ux'}, 'body': sys.argv[-1][5:], 'created_at': '2099-01-01T00:00:00Z'})
    box.write_text(json.dumps(items))
else:
    print(json.dumps([items]))
'''


def launchctl(*args):
    return subprocess.run(['/bin/launchctl', *args], capture_output=True, text=True)


def wait(what, seconds=150):
    for _ in range(seconds * 2):
        value = what()
        if value:
            return value
        time.sleep(.5)
    raise SystemExit('FAIL: timed out')


def main():
    t = pathlib.Path(tempfile.mkdtemp(prefix='merlin-acceptance-')).resolve()
    box, gh, state, plist = t / 'mailbox.json', t / 'gh', t / 'state', t / (LABEL + '.plist')
    (t / 'Inbox/optimized').mkdir(parents=True)
    (t / 'Inbox/optimized/broken.glb').write_bytes(b'x')
    box.write_text('[]')
    gh.write_text(FAKE % sys.executable)
    gh.chmod(0o700)
    plist.write_bytes(plistlib.dumps({'Label': LABEL, 'KeepAlive': True, 'RunAtLoad': True, 'ThrottleInterval': 10, 'StandardOutPath': str(t / 'out.log'), 'StandardErrorPath': str(t / 'out.log'),
                                      'ProgramArguments': [sys.executable, str(HERE / 'supervisor.py'), '--isolated', '--allow', 'manifest', '--state', str(state), '--root', str(t / 'Inbox'), '--gh', str(gh)]}))

    def pid():
        for line in launchctl('print', f'{DOMAIN}/{LABEL}').stdout.splitlines():
            if line.startswith('\tpid = '):
                return int(line.split('=')[1])

    def send(body):
        items = json.loads(box.read_text())
        items.append({'id': 1000 + len(items), 'user': {'login': 'nicholasdenmon08-ux'}, 'body': body, 'created_at': '2099-01-01T00:00:00Z'})
        box.write_text(json.dumps(items))

    def acks():
        return [c['body'].split(' -->')[0][len('<!-- merlin:'):] for c in json.loads(box.read_text()) if c['body'].startswith('<!-- merlin:')]

    try:
        loaded = launchctl('bootstrap', DOMAIN, str(plist))
        if loaded.returncode:
            raise SystemExit('FAIL: could not load the test job: ' + loaded.stderr.strip())
        first = wait(pid)
        wait(lambda: (state / 'heartbeat').exists())
        os.kill(first, signal.SIGKILL)
        send('MERLIN-TASK manifest optimized')  # arrives while the watcher is down
        second = wait(lambda: pid() not in (None, first) and pid())
        print('PASS: killed', first, 'and launchd started', second)
        wait(lambda: len(acks()) >= 3)
        os.kill(second, signal.SIGKILL)
        third = wait(lambda: pid() not in (None, second) and pid())
        time.sleep(5)
        got = acks()
        if sorted(a.split(':')[1] for a in got) != ['receipt', 'result', 'started']:
            raise SystemExit(f'FAIL: acknowledgments {got}')
        print('PASS: after a second restart', third, 'there is exactly one receipt, one execution acknowledgment and one result')
    finally:
        launchctl('bootout', f'{DOMAIN}/{LABEL}')
        print('test job removed:', launchctl('print', f'{DOMAIN}/{LABEL}').returncode != 0, '| scratch files:', t)


if __name__ == '__main__':
    main()
