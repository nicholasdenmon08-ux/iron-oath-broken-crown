// Weather standardization: one engine (weather.js), one shape, legacy saves normalized without a reset.
import test from 'node:test';
import assert from 'node:assert/strict';
import {writeFile, readFile, mkdtemp} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {seedWorld, tick} from '../world.js';
import {regionalWeather, normalizeWeather, normalizeWorldWeather, weatherCondition, applyWeatherMagic, WEATHER_CONDITIONS} from '../weather.js';
import {startServer} from './support/isolated-server.mjs';

const SECRET = 'weather-test-secret-0123456789';
const SHAPE = ['season', 'condition', 'harvest', 'travel', 'trade', 'visibility'].sort();

test('legacy strings normalize to the full object; valid objects are kept as they are', () => {
  assert.deepEqual(normalizeWeather('storm', {day: 200}), {season: 'autumn', condition: 'storm', harvest: 75, travel: 55, trade: 45, visibility: 60});
  assert.equal(normalizeWeather('dust').condition, 'drought', 'arid "dust" was the old name for drought');
  assert.equal(normalizeWeather('hail').condition, 'clear', 'unknown conditions fall back to clear');
  assert.equal(normalizeWeather(null, {day: 300}).season, 'winter');
  const live = regionalWeather({day: 10, regionId: 'region-1'});
  assert.equal(normalizeWeather(live), live, 'a valid object is not rebuilt');
  assert.deepEqual(Object.keys(normalizeWeather({condition: 'rain'})).sort(), SHAPE, 'partial objects are completed');
  for (const v of ['storm', {condition: 'snow'}, {kind: 'drought'}, {type: 'fog'}, 'dust']) assert.ok(WEATHER_CONDITIONS.includes(weatherCondition(v)));
});

test('seasonal outcomes: each season draws from its own pool, climates differ, effects follow the condition', () => {
  const seen = {spring: new Set(), summer: new Set(), autumn: new Set(), winter: new Set()}, arid = new Set();
  for (let day = 0; day < 360; day++) for (const regionId of ['region-0', 'region-1', 'region-2', 'region-3']) {
    const x = regionalWeather({day, regionId});
    assert.equal(x.season, ['spring', 'summer', 'autumn', 'winter'][Math.floor(day / 90)]);
    seen[x.season].add(x.condition);
    arid.add(regionalWeather({day, regionId, climate: 'arid'}).condition);
  }
  assert.ok(seen.winter.has('snow') && !seen.winter.has('drought') && !seen.winter.has('rain'), 'temperate winters bring snow, never drought or rain');
  assert.ok(!seen.summer.has('snow') && !seen.spring.has('snow') && !seen.autumn.has('snow'), 'snow only in winter');
  assert.ok(seen.summer.has('drought') && !seen.spring.has('drought'), 'droughts come in summer');
  assert.ok(!arid.has('snow') && !arid.has('rain') && arid.has('drought'), 'arid regions see drought, never snow or rain');
  assert.ok(normalizeWeather('drought').harvest < normalizeWeather('rain').harvest && normalizeWeather('storm').travel < normalizeWeather('clear').travel);
});

test('one source of truth through the daily tick: every region holds the engine object every day', () => {
  const w = seedWorld(600);
  for (let i = 0; i < 40; i++) {
    tick(w, SECRET);
    for (const r of Object.values(w.regions)) {
      assert.equal(typeof r.weather, 'object', 'never overwritten by a string');
      assert.deepEqual(Object.keys(r.weather).sort(), SHAPE);
      const expected = applyWeatherMagic(w, r, w.day, regionalWeather({day: w.day, regionId: r.id, climate: r.climate ?? (r.realm === 'Yamamah' ? 'arid' : 'temperate')}));
      assert.equal(r.weather.condition, expected.condition, r.id + ' day ' + w.day);
    }
  }
});

test('a legacy world with string weather is normalized in place without touching anything else', () => {
  const w = seedWorld(600);
  for (const [i, r] of Object.values(w.regions).entries()) r.weather = ['storm', 'dust', 'clear', 'snow', 'rain', 'fog'][i % 6];
  const snapshot = () => JSON.stringify({actors: w.actors, day: w.day, treasury: Object.values(w.regions).map(r => r.treasury)});
  const before = snapshot();
  normalizeWorldWeather(w);
  for (const r of Object.values(w.regions)) assert.ok(WEATHER_CONDITIONS.includes(r.weather.condition) && Number.isFinite(r.weather.harvest));
  assert.equal(Object.values(w.regions)[1].weather.condition, 'drought');
  assert.equal(snapshot(), before, 'no reset, no other change');
  tick(w, SECRET);
  for (const r of Object.values(w.regions)) assert.equal(typeof r.weather, 'object');
});

test('HTTP: a saved world with legacy string weather loads, shows weather and keeps its people', {timeout: 120000}, async () => {
  const w = seedWorld(600);
  for (const r of Object.values(w.regions)) r.weather = 'storm';
  const someone = Object.values(w.actors)[5];
  const dir = await mkdtemp(join(tmpdir(), 'iron-weather-')), file = join(dir, 'world.json');
  await writeFile(file, JSON.stringify(w));
  const srv = await startServer({WORLD_FILE: file});
  try {
    const t = await srv.join('Weather Watcher');
    const s = (await srv.call('/state', {token: t})).data;
    assert.equal(s.weather.condition, 'storm', 'the stored condition survives');
    assert.equal(s.weather.travel, 55, 'and its effects now apply');
    assert.equal(s.day, w.day, 'no reset');
    const ex = (await srv.call('/exploration', {token: t})).data;
    const city = ex.places.find(p => p.type === 'city');
    assert.equal((await srv.call('/settlement?place=' + city.id, {token: t})).data.region.weather, 'storm');
    const persisted = JSON.parse(await readFile(file, 'utf8'));
    assert.equal(persisted.actors[someone.id].name, someone.name, 'existing people are kept');
  } finally { await srv.stop(); }
});
