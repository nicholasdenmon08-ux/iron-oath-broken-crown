#!/usr/bin/env node
// Per-subsystem tick timing (lane qa32): which part of a world day is slow on a grown world.
// Loads an ISOLATED world save (e.g. one written by scripts/server-soak.mjs, never the live world), runs N days
// with tick()'s checkpoint observer and prints the slowest subsystems plus the largest save sections.
//   HEAVY_LABEL="tick profile" zsh scripts/heavy.sh node scripts/tick-profile.mjs /tmp/soak/world.json [days=3]
import {readFileSync} from 'node:fs';
import {tick} from '../world.js';
import {migrateWorld} from '../alpha-integrity.js';

const file = process.argv[2], days = Number(process.argv[3] ?? 3);
if (!file) { console.error('usage: tick-profile.mjs WORLD.json [days]'); process.exit(2); }
const w = migrateWorld(JSON.parse(readFileSync(file, 'utf8')));
const sections = Object.entries(w).map(([k, v]) => [k, JSON.stringify(v)?.length ?? 0]).sort((a, b) => b[1] - a[1]).slice(0, 8);
const totals = new Map(); let last, lastName;
const observe = name => { const now = performance.now(); if (lastName) totals.set(name, (totals.get(name) ?? 0) + now - last); last = now; lastName = name; };
const perDay = [];
for (let d = 0; d < days; d++) { const t = performance.now(); last = t; lastName = null; tick(w, 'tick-profile-fixed-seed', observe); perDay.push(Math.round(performance.now() - t)); }
const top = [...totals].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, ms]) => ({checkpoint: k, msPerDay: Math.round(ms / days)}));
console.log(JSON.stringify({file, day: w.day, actors: Object.keys(w.actors).length, socialEdges: Object.keys(w.social ?? {}).length, perDayMs: perDay, slowest: top,
  largestSectionsMb: sections.map(([k, n]) => ({k, mb: Math.round(n / 1e5) / 10}))}, null, 1));
