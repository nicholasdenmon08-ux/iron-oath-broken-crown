import test from 'node:test';import assert from 'node:assert/strict';import {tracks,trackFor,trackFile,adaptiveTrack,houseThemes,arrangements,registeredArrangements} from '../soundtrack.js';import {existsSync} from 'node:fs';
test('soundtrack catalog uses unique local files and rejects traversal',()=>{assert.equal(new Set(tracks.map(t=>t.id)).size,3);for(const t of tracks)assert.ok(existsSync(new URL('../soundtrack/'+t.id+'.mp3',import.meta.url)));assert.equal(trackFile('/soundtrack/../server.js'),undefined);assert.equal(trackFor('war').id,'yamamah');});

test('adaptive soundtrack selects only available exact arrangements',()=>{
 assert.equal(Object.keys(houseThemes).length,8);
 assert.equal(arrangements.length,6);
 assert.equal(adaptiveTrack({house:'mccray',mood:'war',available:['highland-oath-war']}).id,'highland-oath-war');
 assert.equal(adaptiveTrack({house:'mccray',mood:'war',available:['highland-oath-peace']}).id,'yamamah');
 assert.equal(adaptiveTrack({house:'unknown',mood:'mourning'}).id,'cruel-fate');
 assert.equal(adaptiveTrack({house:'__proto__',mood:'invalid'}).id,'gold-leaf');
 assert.equal(adaptiveTrack().id,'gold-leaf');
});

test('installed arrangements are whitelisted for serving',()=>{const ready=['highland-oath-war','../server','unknown-war'];assert.equal(registeredArrangements(ready).length,1);assert.equal(trackFile('/soundtrack/highland-oath-war.mp3',ready),'highland-oath-war');assert.equal(trackFile('/soundtrack/highland-oath-war.mp3'),undefined);assert.equal(trackFile('/soundtrack/../server.mp3',ready),undefined);});

// 2026-12-20 soundtrack audit: every catalogued recording is deployed, house themes follow stable ids and
// lineage (canon spellings like "Mcray", "Skold" and "the Third" no longer break them), and a house's anthem
// plays in peace instead of the same shared track for everyone.
import {originalCatalog as catalogue, adaptiveTrack as pickTrack, musicHouseFor} from '../soundtrack.js';
import {seedWorld as seed} from '../world.js';
import {initializeStrategy as strategy} from '../strategy.js';
test('every catalogued recording has a deployable file', () => {
  const missing = catalogue.filter(t => !existsSync(new URL('../soundtrack/' + t.id + '.mp3', import.meta.url)));
  assert.deepEqual(missing.map(t => t.id), []);
});
test('house themes resolve from stable ids and lineage', () => {
  const w = strategy(seed(600));
  const expect = {delmont: 'delmont', 'delmont-eliza': 'elswyth', 'delmont-sloane': 'lyanne', halvar: 'halvar', 'halvar-son-1': 'halvar', mccray: 'mccray', 'zen-mccray': 'mccray', rowan: 'peregrine', 'nat-stevenson': 'stevenson'};
  for (const [id, house] of Object.entries(expect)) if (w.actors[id]) assert.equal(musicHouseFor(w, id), house, id);
});
test('a house hears its own anthem in peace, shared music in war', () => {
  const available = catalogue.map(t => t.id);
  assert.equal(pickTrack({house: 'mccray', mood: 'peace', available, random: () => 0}).house, 'mccray');
  assert.equal(pickTrack({house: 'mccray', mood: 'war', available, random: () => 0}).mood, 'war');
  const seen = new Set(); for (let i = 0; i < 10; i++) seen.add(pickTrack({mood: 'war', available, random: () => i / 10}).id);
  assert.ok(seen.size >= 2, 'war music rotates between recordings');
});
