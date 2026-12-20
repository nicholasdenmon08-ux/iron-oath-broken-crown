// Small deterministic fixture for the society tests (not a test file itself).
export function person(id, extra = {}) {
  return {id, name: id.toUpperCase(), kind: 'npc', alive: true, age: 30, regionId: 'r1', gold: 500, food: 10, soldiers: 0, rank: 0,
    trust: {}, relationships: {}, professions: {}, ...extra};
}
export function fixture() {
  const w = {day: 10, seed: 'society-test', actors: {}, regions: {}, missions: {}, journal: [], accounts: {}};
  for (const id of ['r1', 'r2']) w.regions[id] = {id, name: id, realm: 'Westmark', treasury: 1000, population: 10000, foodSupply: 5000, foodDemand: 1000, unrest: 10, market: {food: 1000, wood: 500, iron: 200}, neighbors: id === 'r1' ? ['r2'] : ['r1']};
  const add = (id, extra) => (w.actors[id] = person(id, extra));
  add('boss', {rank: 1, professions: {merchant: {active: true, xp: 120, level: 5}}});
  add('smith', {professions: {artisan: {active: true, xp: 10, level: 0}}});
  add('master', {professions: {artisan: {active: true, xp: 160, level: 7}}});
  add('farmer', {professions: {farmer: {active: true, xp: 0, level: 0}}});
  add('far', {regionId: 'r2', professions: {artisan: {active: true, xp: 10, level: 0}}});
  add('child', {age: 12, parentIds: ['boss'], professions: {}});
  add('player', {kind: 'player', accountId: 'acc-p', professions: {artisan: {active: true, xp: 0, level: 0}}});
  w.accounts['acc-p'] = {id: 'acc-p', ageBand: 'adult', actorId: 'player', blocked: []};
  return w;
}
export function totalGold(w) {
  return Object.values(w.actors).reduce((s, a) => s + (a.gold ?? 0), 0) + Object.values(w.regions).reduce((s, r) => s + (r.treasury ?? 0), 0) +
    Object.values(w.institutions?.records ?? {}).reduce((s, i) => s + (i.treasury ?? 0), 0);
}
export function code(fn) { try { fn(); } catch (e) { return e.code ?? e.message; } return null; }
