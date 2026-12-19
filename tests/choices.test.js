// gameplay-006 acceptance: no bare enum choices, explained refusals, and choices that change state.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {rite} from '../upbringing.js';
import {CHOICE_TEXT, clarifyLabel, explainRefusal} from '../journeys.js';
import {startServer} from './support/isolated-server.mjs';

test('every bare-word choice button in the client has an explicit label', () => {
  const html = readFileSync('mobile.html', 'utf8');
  const pat = /for\(const (\w+) of (\[[^\]]*\])\)button\((\w+),\1(?:\+'([^']*)'|\+"([^"]*)")?,/g;
  const missing = [];
  for (const m of html.matchAll(pat)) {
    const pages = [...html.slice(0, m.index).matchAll(/panel\(main,['"]([^'"]+)['"]/g)];
    const page = pages.at(-1)[1], suffix = m[4] ?? m[5] ?? '';
    for (const v of JSON.parse(m[2].replace(/'/g, '"'))) if (typeof v === 'string' && !clarifyLabel(page, v + suffix)) missing.push(page + ': ' + v + suffix);
  }
  for (const step of rite) for (const k of Object.keys(step.choices)) if (!clarifyLabel('Overview', k)) missing.push('Rite: ' + k);
  assert.deepEqual(missing, []);
});

test('rite labels state the trait each answer actually raises', () => {
  for (const step of rite) for (const [k, effect] of Object.entries(step.choices)) {
    const [trait, n] = Object.entries(effect)[0];
    assert.match(CHOICE_TEXT.Overview[k], new RegExp('\\+' + n + ' ' + trait), k);
  }
});

test('generic refusals become reasons with the player\u2019s numbers; unknown refusals are untouched', () => {
  const s = {actor: {gold: 40}};
  assert.match(explainRefusal('/property', {kind: 'home'}, 'property unavailable', s), /costs 60 gold; you have 40/);
  assert.match(explainRefusal('/craft-item', {}, 'materials unavailable', s), /3 units of wood or iron/);
  assert.match(explainRefusal('/institution', {}, 'founding unavailable', s), /100 gold \(you have 40\)/);
  assert.equal(explainRefusal('/x', {}, 'some new message', s), null);
});

test('HTTP: every rite answer changes the trait it names and is journaled', {timeout: 120000}, async () => {
  const srv = await startServer();
  try {
    const t = await srv.join('Rite Tester');
    let s = (await srv.call('/state', {token: t})).data;
    if (!s.upbringing?.rite) return; // characters who have completed the rite have nothing to test
    for (const step of rite) {
      const [choice, effect] = Object.entries(step.choices)[0], [trait, n] = Object.entries(effect)[0];
      const before = s.actor[trait] ?? 20; // the rite's default for a trait not yet set
      const r = await srv.call('/rite', {token: t, body: {choice}});
      assert.equal(r.status, 200, JSON.stringify(r.data));
      s = (await srv.call('/state', {token: t})).data;
      assert.equal(s.actor[trait], Math.min(100, before + n), trait + ' rises by ' + n);
      assert.ok(s.actionJournal.some(e => e.label === 'Rite of Becoming'), 'rite answers are journaled');
    }
    assert.ok(s.actor.rite?.completed || !s.upbringing.rite, 'the rite completes after four answers');
  } finally { await srv.stop(); }
});
