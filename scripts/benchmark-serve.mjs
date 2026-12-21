#!/usr/bin/env node
// Cinematic benchmark (lane #26): serve the benchmark fixture to a phone on the SAME PRIVATE Wi-Fi for real-device QA
// (Nicholas's iPhone). Not a deployment: a temporary local world on this Mac, bound to its LAN address only while
// the script runs, IMMERSIVE_DEV on, no Railway, no accounts other than the disposable fixture character.
// Ctrl-C stops it and deletes the world.
//
//   node scripts/benchmark-serve.mjs [--light golden|overcast] [--port 8766]
import {networkInterfaces} from 'node:os';
import {createFixture, LIGHTS} from './lib/benchmark-fixture.mjs';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const here = new URL('..', import.meta.url).pathname, light = LIGHTS[arg('light', 'golden')], port = Number(arg('port', 8766));
const lan = Object.values(networkInterfaces()).flat().find(a => a && a.family === 'IPv4' && !a.internal && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a.address))?.address;
if (!lan) { console.error('No private LAN address found; connect this Mac to the private Wi-Fi first.'); process.exit(2); }
const f = await createFixture({root: here, host: lan, port, log: (k, v) => console.log('fixture', k, JSON.stringify(v))});
const stop = async () => { await f.dispose().catch(() => {}); process.exit(0); };
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, stop);
await f.setup(); await f.prepare(light); await f.clockAt(light.hour);
const u = (q, withToken) => `http://${lan}:${port}/dev/benchmark/?${q}${withToken ? '#t=' + encodeURIComponent(f.token) : ''}`;
console.log(`\nBenchmark fixture ready (${light.id}). Open on the iPhone (same Wi-Fi), first link once to sign in:\n`);
console.log('  1  sign in + Standard, S3 chase, measure :', u('tier=standard&station=S3&measure=1', true));
console.log('  2  Standard, S6 hero three-quarter        :', u('tier=standard&station=S6&freeze=1'));
console.log('  3  High (stress), S3, measure              :', u('tier=high&station=S3&measure=1'));
console.log('  4  Standard, S2 wall-walk establishing     :', u('tier=standard&station=S2&freeze=1'));
console.log('\nThe server hour drifts one game hour every 2.5 minutes; restart this script for a fresh hour. Ctrl-C to stop.');
