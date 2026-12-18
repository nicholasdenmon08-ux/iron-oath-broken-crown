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
