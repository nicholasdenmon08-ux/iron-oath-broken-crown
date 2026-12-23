import json, pathlib, struct, subprocess, tempfile, unittest
import assets, prepare, supervisor
from jobs import Queue, MAX_ATTEMPTS


def glb(path, doc, binary=b''):
    j = json.dumps(doc).encode()
    j += b' ' * (-len(j) % 4)
    body = struct.pack('<I4s', len(j), b'JSON') + j
    if binary:
        binary += b'\0' * (-len(binary) % 4)
        body += struct.pack('<I4s', len(binary), b'BIN\0') + binary
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(b'glTF' + struct.pack('<II', 2, 12 + len(body)) + body)


PNG = b'\x89PNG\r\n\x1a\n' + struct.pack('>I4sII', 13, b'IHDR', 64, 32) + b'\0' * 9
KNIGHT = {'meshes': [{'primitives': [{'attributes': {'POSITION': 0}, 'indices': 1}]}], 'nodes': [{'mesh': 0}, {'mesh': 0}],
          'accessors': [{'count': 4, 'min': [-1, 0, -1], 'max': [1, 2, 1]}, {'count': 6}, {'count': 2, 'max': [1.5]}],
          'skins': [{'joints': [0, 1]}], 'animations': [{'name': 'Walk', 'samplers': [{'input': 2}], 'channels': [{}]}],
          'materials': [{'name': 'steel'}], 'images': [{'bufferView': 0}], 'bufferViews': [{'byteLength': len(PNG)}]}


class Mailbox:
    def __init__(self):
        self.items, self.down, self.n = [], False, 0

    def add(self, body, login=supervisor.OWNER):
        self.n += 1
        self.items.append({'id': self.n, 'login': login, 'body': body, 'created': '2099-01-01T00:00:00Z'})

    def comments(self, since):
        if self.down:
            raise subprocess.SubprocessError('offline')
        return list(self.items)

    def post(self, body):
        if self.down:
            raise subprocess.SubprocessError('offline')
        self.add(body)

    def acks(self):
        return [c['body'].split('\n')[0] for c in self.items if c['body'].startswith('<!-- merlin:')]


class Base(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        t = pathlib.Path(self.tmp.name).resolve()
        self.root, self.state, self.mail, self.now = t / 'Inbox', t / 'state', Mailbox(), [1_800_000_000.0]
        glb(self.root / 'optimized/knight/knight.glb', KNIGHT, PNG)
        (self.root / 'optimized/knight/manifest.json').write_text('{"licence": "CC0 1.0"}')
        glb(self.root / 'optimized/QUARANTINE-x/wall.glb', {'meshes': []})
        (self.root / 'optimized/broken.glb').write_bytes(b'not a model')
        self.backups = {'good': t / 'disk/Merlin', 'absent': t / 'unmounted/drive/Merlin'}
        (t / 'disk').mkdir()

    def tearDown(self):
        self.tmp.cleanup()

    def worker(self):
        return supervisor.Worker(self.state, self.root, self.mail, self.backups, clock=lambda: self.now[0], allow=supervisor.TYPES)


class Assets(Base):
    def test_a_text_record_names_a_licence_only_when_it_says_one(self):
        f = self.root / 'optimized/pack/a.glb'
        glb(f, {'meshes': []})
        note = f.parent / 'LICENSE.txt'
        note.write_text('------\nCastle Kit\nLicense: Creative Commons Zero, CC0\n')
        self.assertEqual(assets.licence(self.root, f)['licence'], 'CC0')
        note.write_text('UNAPPROVED. Built by a script.\n')
        self.assertEqual(assets.licence(self.root, f), {'status': 'record to read', 'licence': None, 'record': 'optimized/pack/LICENSE.txt'})

    def test_inspection_licences_and_determinism(self):
        before = {p: p.read_bytes() for p in self.root.rglob('*') if p.is_file()}
        records, summary = assets.build(self.root, 'optimized', 'manifest')
        by = {r['path'].split('/')[-1]: r for r in records}
        k = by['knight.glb']['glb']
        self.assertEqual((k['triangles'], k['trianglesDrawn'], k['skeletons'][0]['joints'], k['animations'][0]['seconds']), (2, 4, 2, 1.5))
        self.assertEqual((k['textures'][0]['format'], k['textures'][0]['width'], k['textures'][0]['height']), ('png', 64, 32))
        self.assertEqual(by['knight.glb']['licence']['licence'], 'CC0 1.0')
        self.assertEqual(by['wall.glb']['licence']['status'], 'quarantined')
        self.assertEqual((by['broken.glb']['licence']['status'], by['broken.glb']['class']), ('unverified', 'unreadable'))
        self.assertEqual(summary['unreadable'], 1)
        self.assertEqual(records, assets.build(self.root, 'optimized', 'manifest')[0])
        self.assertEqual(before, {p: p.read_bytes() for p in self.root.rglob('*') if p.is_file()})


class Prepare(Base):
    def setUp(self):
        super().setUp()
        doc = {**KNIGHT, 'buffers': [{'byteLength': 4}], 'images': [{'uri': 'wood.png'}], 'textures': [{'source': 0}], 'bufferViews': [{'buffer': 0, 'byteLength': 4}]}
        for key in ('skins', 'animations'):
            doc.pop(key)
        self.chair = self.root / 'optimized/chairs/chair.glb'
        glb(self.chair, doc, b'geom')
        (self.chair.parent / 'wood.png').write_bytes(PNG)
        (self.chair.parent / 'manifest.json').write_text('{"licence": "CC0 1.0"}')
        self.out = self.state / 'prepared'
        self.out.mkdir(parents=True)

    def run_it(self):
        work, summary = prepare.build(self.root, 'optimized', self.out)
        return {i['source'].split('/')[-1]: i for i in work}, summary

    def test_an_outside_texture_is_moved_inside_and_nothing_else_changes(self):
        before = {p: p.read_bytes() for p in self.root.rglob('*') if p.is_file()}
        item = self.run_it()[0]['chair.glb']
        c = item['candidate']
        packed = self.out / c['file']
        doc, binary = assets.read_glb(packed)
        self.assertNotIn('uri', doc['images'][0])
        self.assertTrue(bytes(binary).startswith(b'geom') and PNG in bytes(binary))
        self.assertEqual((c['sha256'], c['bytes'], c['tier'], c['maxTextureEdge']), (assets.sha256(packed), packed.stat().st_size, 'prop', 64))
        self.assertEqual(before, {p: p.read_bytes() for p in self.root.rglob('*') if p.is_file()})
        first = packed.read_bytes()
        self.run_it()
        self.assertEqual(first, packed.read_bytes())

    def test_it_never_confirms_a_licence_or_approves_art(self):
        c = self.run_it()[0]['chair.glb']['candidate']
        self.assertEqual((c['approval']['status'], c['licence']['webglDelivery'], c['licence']['commercialUse'], c['provenance']['url']), ('pending', None, None, None))

    def test_unlicensed_quarantined_and_escaping_models_are_stopped(self):
        (self.root.parent / 'secret.png').write_bytes(PNG)
        (self.root / 'optimized/QUARANTINE-x/skin.png').write_bytes(PNG)
        doc, binary = assets.read_glb(self.chair)
        doc['images'] = [{'uri': '../../../secret.png'}]
        glb(self.chair.parent / 'escape.glb', doc, bytes(binary))
        doc['images'] = [{'uri': '../QUARANTINE-x/skin.png'}]
        glb(self.chair.parent / 'borrowed.glb', doc, bytes(binary))
        glb(self.root / 'optimized/loose/loose.glb', {**KNIGHT, 'materials': []}, PNG)
        items, _ = self.run_it()
        for name in ('wall.glb', 'broken.glb', 'loose.glb'):
            self.assertIn('licence', items[name]['blocked'])
        self.assertIn('texture not found', items['escape.glb']['blocked'])
        self.assertIn('different licence', items['borrowed.glb']['blocked'])
        doc['images'] = [{'uri': 'https://example.com/a.png'}]
        glb(self.chair.parent / 'web.glb', doc, bytes(binary))
        self.assertIn('texture not found', self.run_it()[0]['web.glb']['blocked'])
        self.assertEqual(sorted(p.name for p in self.out.iterdir() if 'web' in p.name or 'loose' in p.name), [])

    def test_the_job_delivers_every_file_with_checksums(self):
        w = self.worker()
        self.mail.add('MERLIN-TASK prepare optimized')
        w.cycle()
        out = self.state / 'out/gh1'
        listed = [l.split('  ')[1] for l in (out / 'SHA256SUMS').read_text().splitlines()]
        self.assertIn('manifest.json', listed)
        self.assertTrue(any(n.endswith('.glb') for n in listed))
        self.assertEqual(sorted(listed + ['SHA256SUMS']), sorted(p.name for p in out.iterdir()))
        self.assertIn('checksums match', json.loads(w.queue.job('gh1')['result'])['backups']['good'])


class Credential(unittest.TestCase):
    def test_only_a_fine_grained_token_and_never_the_owners_login(self):
        for bad in ('', 'gho_abc', 'ghp_abc'):
            with self.assertRaises(ValueError):
                supervisor.own_environment(bad, '/tmp/none')
        env = supervisor.own_environment('github_pat_x', '/tmp/none')
        self.assertEqual((env['GH_TOKEN'], env['GH_CONFIG_DIR']), ('github_pat_x', '/tmp/none'))
        self.assertNotIn('GITHUB_TOKEN', env)


class Queueing(Base):
    def test_one_message_one_job_one_of_each_acknowledgment(self):
        w = self.worker()
        self.mail.add('MERLIN-TASK manifest optimized')
        for _ in range(3):
            w.cycle()
        self.assertEqual([a.split(':')[2].split()[0] for a in self.mail.acks()], ['receipt', 'started', 'result'])
        result = json.loads(w.queue.job('gh1')['result'])
        self.assertEqual(result['files'], 3)
        self.assertIn('checksums match', result['backups']['good'])
        self.assertIn('FAILED', result['backups']['absent'])
        self.worker().cycle()  # a restarted worker posts nothing again
        self.assertEqual(len(self.mail.acks()), 3)

    def test_only_fixed_commands_from_the_owner(self):
        w = self.worker()
        self.mail.add('MERLIN-TASK manifest optimized', login='someone-else')
        for body in ('MERLIN-TASK manifest ../..', 'MERLIN-TASK shell', 'please run MERLIN-TASK manifest', 'MERLIN-TASK manifest optimized; rm -rf /', 'MERLIN-INVENTORY-001'):
            self.mail.add(body)
        w.cycle()
        self.assertEqual(w.queue.db.execute('SELECT COUNT(*) FROM jobs').fetchone()[0], 0)

    def test_a_job_type_the_configuration_does_not_name_never_runs(self):
        w = supervisor.Worker(self.state, self.root, self.mail, self.backups, clock=lambda: self.now[0], allow=['health'])
        self.mail.add('MERLIN-TASK manifest optimized')
        w.cycle()
        self.assertEqual(w.queue.db.execute('SELECT COUNT(*) FROM jobs').fetchone()[0], 0)
        self.assertEqual(self.mail.acks(), [])

    def test_crash_mid_job_is_recovered_and_still_acknowledged_once(self):
        w = self.worker()
        self.mail.add('MERLIN-TASK inventory')
        w.poll()
        w.queue.claim('merlin')
        w.send()  # acknowledged, then the process dies
        again = self.worker()
        self.assertEqual(again.queue.recover('merlin'), ['gh1'])
        self.now[0] += 120
        again.cycle()
        self.assertEqual(again.queue.job('gh1')['state'], 'done')
        self.assertEqual(len(self.mail.acks()), 3)

    def test_posted_but_unmarked_message_is_not_repeated(self):
        w = self.worker()
        self.mail.add('MERLIN-TASK inventory')
        w.poll()
        self.mail.post(w.message(w.queue.job('gh1'), 'receipt')[1])  # died between posting and marking
        w.cycle()
        self.assertEqual(len(self.mail.acks()), 3)

    def test_network_loss_keeps_results_until_it_returns(self):
        w = self.worker()
        self.mail.add('MERLIN-TASK inventory')
        w.poll()
        self.mail.down = True
        self.assertFalse(w.cycle())
        self.assertEqual(w.queue.job('gh1')['state'], 'done')
        self.mail.down = False
        self.assertTrue(w.cycle())
        self.assertEqual(len(self.mail.acks()), 3)

    def test_failures_back_off_then_give_up(self):
        w = self.worker()
        self.mail.add('MERLIN-TASK manifest library-127')  # that folder does not exist here
        w.cycle()
        first = w.queue.job('gh1')
        self.assertEqual((first['state'], first['attempts']), ('queued', 1))
        w.cycle()
        self.assertEqual(w.queue.job('gh1')['attempts'], 1, 'not before its retry time')
        for _ in range(MAX_ATTEMPTS):
            self.now[0] += 3600
            w.cycle()
        self.assertEqual((w.queue.job('gh1')['state'], w.queue.job('gh1')['attempts']), ('failed', MAX_ATTEMPTS))
        self.assertIn('FAILED', [c['body'] for c in self.mail.items][-1])

    def test_agents_have_separate_queues_and_only_stale_jobs_are_reclaimed(self):
        q = Queue(self.tmp.name + '/q', clock=lambda: self.now[0])
        self.assertTrue(q.add('m1', 'claude', 'x', ''))
        self.assertFalse(q.add('m1', 'claude', 'x', ''))
        q.add('m2', 'gravity', 'x', '')
        self.assertEqual(q.claim('claude')['id'], 'm1')
        self.assertIsNone(q.claim('merlin'))
        self.assertEqual(q.recover('claude', older_than=300), [])
        self.now[0] += 301
        self.assertEqual(q.recover('claude', older_than=300), ['m1'])
        self.assertEqual(q.job('m2')['state'], 'queued')


if __name__ == '__main__':
    unittest.main()
