// rc-58 release-candidate guards: release-approved art only on the player path, test-only props off, one cache key.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
const read = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const playerFiles = readdirSync(new URL('..', import.meta.url)).filter(f => /\.(js|html)$/.test(f) && !/-dev\.js$/.test(f));

test('Gravity wardrobe: no stick figures, no dev art, test-only sword/shield layers off by default', async () => {
  const pd = read('paperdoll.js');
  assert.match(pd, /export const NO_STICK_FIGURES = true;/); assert.match(pd, /export const DEV_ART = false;/);
  assert.match(pd, /allowTestOnlyProps = false/);
  for (const f of playerFiles) assert.doesNotMatch(read(f), /allowTestOnlyProps\s*:\s*true/, f + ' turns test-only props on');
});
test('the player wardrobe is mounted without candidate hero art or a custom knight base (approved sprites via /knight/2d only)', () => {
  const iu = read('integration-ui.js'), call = iu.match(/import\('\/wardrobe-ui\.js\?v=\d+'\)\.then\(m => m\.mountWardrobe\(host, (\{[^}]*\})\)/);
  assert.ok(call, 'wardrobe mount found'); assert.doesNotMatch(call[1], /heroKnightUrl|knightBaseUrl|portraitUrl|knightKit|allowTestOnlyProps/);
  const code = f => read(f).split('\n').filter(l => !l.trim().startsWith('//')).join('\n');
  for (const f of playerFiles) assert.doesNotMatch(code(f), /knight_v3_\d+\.png|Merlin Studios\/Inbox|\/Inbox\//, f);
});
