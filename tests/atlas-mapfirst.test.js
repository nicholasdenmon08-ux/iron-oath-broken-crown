// Map-first shell, own-character medallion and the local HUD (mailbox #14a and #15, distant marker).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {seedWorld} from '../world.js';
import {initializeGeography} from '../geography.js';
import {liveActivity} from '../atlas-live.js';
import {hudModel, travelEffectText, selfCrestSvg, browseList, WEATHER_LABEL} from '../atlas-client.js';
import {landingPage, resumePage} from '../nav-shell.js';
import {PHASE_LABEL, hourOf} from '../npc-schedule.js';

const weather = {season: 'autumn', condition: 'rain', harvest: 115, travel: 85, trade: 90, visibility: 85};

test('HUD: weather from the server only; what the server does not model is a reported gap', () => {
  const m = hudModel({state: {weather, region: {id: 'region-5', name: 'Westmark'}}, live: {self: {time: {label: 'Evening'}}, people: [{own: true, placeName: 'Delmont', place: 'p1'}]}});
  assert.equal(m.condition, 'Rain'); assert.equal(m.season, 'Autumn'); assert.equal(m.time, 'Evening');
  assert.equal(m.travel, 'Travel 15% slower');
  assert.equal(m.temperature, null, 'the server models no temperature, so none is shown');
  assert.deepEqual(m.gaps, ['temperature']);
  assert.equal(m.location, 'Delmont'); assert.equal(m.kind, 'settlement'); assert.equal(m.regionName, 'Westmark');
  const empty = hudModel({});
  assert.deepEqual(empty.gaps, ['condition', 'temperature', 'season', 'time of day', 'travel effect']);
  assert.equal(empty.condition, null); assert.equal(empty.time, null);
  assert.equal(travelEffectText(100), 'Roads open: travel at normal pace');
  assert.match(travelEffectText(55), /45% slower — the roads are hard going/);
  assert.equal(travelEffectText(undefined), null);
  for (const c of ['clear', 'rain', 'drought', 'storm', 'fog', 'snow']) assert.ok(WEATHER_LABEL[c]);
});

test('HUD location: settlement, travelling, your region, else in the wilds — from real state', () => {
  const region = {id: 'region-5', name: 'Westmark'};
  assert.equal(hudModel({state: {region, travel: {destination: 'x', destinationName: 'Ashford'}}}).location, 'Travelling to Ashford');
  assert.equal(hudModel({state: {region, army: {march: {destinationName: 'Dunmere'}}}}).location, 'Marching to Dunmere');
  assert.equal(hudModel({state: {region, army: {march: {destinationName: 'Dunmere'}, camp: {commanderAway: true}}}}).kind, 'region', 'an army marching without you does not move you');
  const at = hudModel({state: {region}, live: {people: [{own: true, approximate: true, placeName: null}]}});
  assert.equal(at.location, 'In Westmark', 'no recorded place: your region, never an invented settlement'); assert.equal(at.kind, 'region');
  assert.equal(hudModel({state: {}}).location, 'In the wilds');
  assert.equal(hudModel({state: {region}, where: {region: 'region-5', name: 'The Gilded Stag in Delmont'}}).location, 'The Gilded Stag in Delmont');
  assert.equal(hudModel({state: {region}, where: {region: 'region-0', name: 'Elsewhere'}}).kind, 'region', 'a stale place from another region is ignored');
});

test('the hour of the game day reaches the atlas from the server clock (same rule as the towns)', () => {
  const w = seedWorld(); initializeGeography(w);
  const viewer = Object.values(w.actors).find(a => a.kind === 'npc' && a.age >= 25);
  viewer.kind = 'player';
  const now = Date.now(); w.clock = {...(w.clock ?? {}), nextTickAt: now + 15 * 60000}; // three quarters through the day
  const live = liveActivity(w, viewer.id, {now, clockRunning: true});
  assert.equal(live.self.time.hour, hourOf(w, now)); assert.equal(live.self.time.hour, 18);
  assert.equal(live.self.time.label, PHASE_LABEL[live.self.time.phase]);
  assert.ok(live.self.arms && typeof live.self.arms.field === 'string', 'your own arms, for the medallion');
  assert.ok(!('time' in (live.people.find(p => !p.own) ?? {})), 'nothing about anyone else is added');
});

test('own medallion: arms and monogram, never a pawn or a drawn face', () => {
  const crest = selfCrestSvg('Lady Mira Ashdown', {field: '#224466', other: '#eeddaa', division: 'per-pale', charge: 'none'});
  assert.match(crest, />MA</); assert.match(crest, /#224466/);
  assert.doesNotMatch(crest, /ioPersonPin|<circle cx="11" cy="8"/);
  assert.match(selfCrestSvg('Aldric'), />A</);
  assert.doesNotMatch(selfCrestSvg('<b>x</b>'), /<b>/);
  const src = readFileSync(new URL('../atlas-client.js', import.meta.url), 'utf8');
  assert.match(src, /peopleForBand\(list\.filter\(p => !p\.own/, 'you are drawn by the medallion, not the people pins');
  assert.match(src, /portraitImage\(id, token\(\)/, 'the portrait comes only from the approval- and privacy-checked endpoint');
  assert.match(src, /setFigure/, 'hook for the close-zoom animated figure');
  assert.match(src, /const recentre = \(\) => \{ const p = selfPosition\(\); if \(p\) map\.flyTo/, 'Return to my location only moves the camera');
});

test('browse settlements: grouped by region, capital first, filterable', () => {
  const list = [{id: 'a', name: 'Dunmere', regionName: 'Westmark', rank: 3}, {id: 'b', name: 'Delmont', regionName: 'Westmark', rank: 0}, {id: 'c', name: 'Ashford', regionName: 'Ashford', rank: 2}];
  const g = browseList(list);
  assert.deepEqual(g.map(x => x.region), ['Ashford', 'Westmark']);
  assert.deepEqual(g[1].places.map(p => p.name), ['Delmont', 'Dunmere']);
  assert.deepEqual(browseList(list, 'dun').flatMap(x => x.places.map(p => p.id)), ['a']);
  assert.deepEqual(browseList(list, 'ashford').flatMap(x => x.places.map(p => p.id)), ['c']);
  const mine = browseList(list, '', {first: 'Westmark', cap: 1});
  assert.equal(mine[0].region, 'Westmark', 'your own region first'); assert.deepEqual(mine[0].places.map(p => p.id), ['b']); assert.equal(mine[0].more, 1);
});

test('landing stays atlas-first; "Continue" offers the last page away from the map', () => {
  const have = new Set(['Overview', 'Map', 'Military', 'Market']);
  assert.equal(landingPage({have}), 'Map');
  assert.equal(resumePage({previous: 'Military', landed: 'Map', have}), 'Military');
  assert.equal(resumePage({previous: 'Map', landed: 'Map', have}), null);
  assert.equal(resumePage({previous: 'Military', landed: 'Military', have}), null, 'a deep link already opened it');
  assert.equal(resumePage({previous: 'Gone', landed: 'Map', have}), null);
  assert.equal(resumePage({have}), null);
  const src = readFileSync(new URL('../nav-shell.js', import.meta.url), 'utf8');
  assert.match(src, /setMapFirst\(page === 'Map'\)/);
  assert.match(src, /body\.ioShell\.ioMapFirst #main>section\.ioAtlasPage\{top:58px;left:64px/, 'desktop: the map fills the view under the status bar beside a 64px rail');
});
