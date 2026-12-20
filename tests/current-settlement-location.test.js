// Live defect 2026-12-20 (Nicholas): "Current settlement" kept showing a remote place opened from the atlas
// (Castle Stonefieldhaven, "Viewing from afar") while the player was in Westmark. A place opened from the atlas
// is a one-time browse; Current settlement must otherwise resolve to the player's actual location.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const src = readFileSync(new URL('../integration-ui.js', import.meta.url), 'utf8');
const open = src.slice(src.indexOf('export function openSettlement'), src.indexOf('const CATEGORY_ORDER'));

test('opening a settlement from the atlas is never persisted as the current settlement', () => {
  assert.ok(open.includes('browseOnce = placeId'), 'atlas opens are one-time browses');
  assert.ok(!/sessionStorage\.setItem/.test(open), 'openSettlement must not persist the remote choice');
});

test('a stored choice without the location it was made from is discarded', () => {
  assert.ok(!src.includes('c.from === undefined ||'), 'legacy choices without an origin must not override the real location');
  assert.ok(src.includes("c.from !== undefined && c.from === (current?.id ?? null)"));
});

test('viewing elsewhere offers a way back to the real location without travelling', () => {
  assert.ok(src.includes("className: 'ioTownReturn'") && src.includes('Return to my location'));
  const ctl = src.slice(src.indexOf('const returnControl'), src.indexOf("let bar = host.querySelector('.ioTownPicker')"));
  assert.ok(!/api\(|rawApi\(|\/travel|\/exploration'\s*,\s*\{/.test(ctl), 'returning is navigation only: no server call, no travel');
});
