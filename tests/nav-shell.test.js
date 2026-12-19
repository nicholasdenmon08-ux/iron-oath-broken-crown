// Navigation overhaul: every gameplay page has exactly one home in the five-destination architecture.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {ROUTES, DESTINATIONS, routeForPage, routeForHash, parentOf, pendingDecisions, statusLine} from '../nav-shell.js';

const html = readFileSync(new URL('../mobile.html', import.meta.url), 'utf8');
const pages = [...new Set([...html.matchAll(/panel\((?:main|m),'([^']+)'/g)].map(m => m[1]))];

test('every existing page is assigned to a destination, group and stable route', () => {
  assert.ok(pages.length >= 40, 'found the game pages: ' + pages.length);
  const missing = pages.filter(p => !ROUTES.some(r => r.page === p));
  assert.deepEqual(missing, [], 'pages without a home');
  const ids = ROUTES.map(r => r.id);
  assert.equal(new Set(ids).size, ids.length, 'route ids are unique');
  assert.equal(new Set(ROUTES.map(r => r.page)).size, ROUTES.length, 'each page appears once');
  const dests = new Set([...DESTINATIONS.map(d => d.id), 'account']);
  for (const r of ROUTES) { assert.ok(dests.has(r.dest), r.page); assert.match(r.id, /^[a-z]+\/[a-z0-9-]+$/); assert.ok(r.group && r.label); }
  assert.deepEqual(DESTINATIONS.map(d => d.label), ['World', 'Character', 'Domain', 'Military', 'Journal']);
});

test('routes resolve from hashes, have a parent, and unknown pages still get a home', () => {
  for (const r of ROUTES) { assert.equal(routeForHash('#/' + r.id), r); if (r.dest !== 'account') assert.equal(parentOf(r).id, r.dest); }
  assert.equal(routeForHash('#/nowhere/at-all'), null);
  assert.equal(routeForPage('Military').id, 'military/armies');
  assert.equal(routeForPage('Map').id, 'world/strategic-atlas');
  assert.equal(routeForPage('A future page').dest, 'character');
  for (const d of DESTINATIONS) assert.ok(ROUTES.some(r => r.dest === d.id), d.id + ' has pages');
});

test('pending decisions and status come only from genuine state', () => {
  assert.deepEqual(pendingDecisions({}), []);
  const s = {court: {offers: [{}, {}]}, politics: {requests: [{}]}, militaryCommand: {offers: []}};
  assert.deepEqual(pendingDecisions(s).map(p => [p.count, p.page]), [[2, 'Court'], [1, 'Fealty']]);
  const st = statusLine({day: 4, region: {name: 'Ashford'}, weather: {season: 'spring'}, actor: {name: 'A', gold: 5, food: 9, soldiers: 3},
    army: {march: {destinationName: 'Yamamah', arrivalDay: 6}}});
  assert.equal(st.duty, 'Marching to Yamamah · arrives day 6'); assert.equal(st.place, 'Ashford'); assert.equal(st.day, 4);
  assert.equal(statusLine({actor: {}, army: {camp: {placeName: 'Ashford', commanderAway: true}}}).duty, 'Army encamped at Ashford · you are away');
});
