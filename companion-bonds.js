// What missions do to the bond between a lord and those who serve them. Only the existing measures move: a sworn officer's
// loyalty (fealty), and a child's or apprentice's trust. The two stay separate, and neither ever forces anyone to agree.
// Every effect has a cause the page can name, and all of them are bounded, so the same errand repeated earns nothing.
import {NPC_PREFERENCES} from './engine.js';
import {adjustTrust} from './society-common.js';
import {characterAbsent} from './absence.js';

// Provisional balance for Nicholas and Sid. Points of loyalty or trust; gain and loss are the most a person's bond can move in a window of days.
export const BONDS = Object.freeze({success: 3, partial: 1, failure: -1, suited: 1, unsuited: -3, led: 2, harmed: -2, brokenPromise: -4, forsaken: -6, rescued: 10, mentored: 1,
  gain: 6, loss: 12, window: 28, ceiling: 90, forsakenAfter: 21, hard: 60});
let rules = {...BONDS};
export function configureBonds(changes = {}) { for (const [k, v] of Object.entries(changes)) if (!Object.hasOwn(BONDS, k) || !Number.isInteger(v) || Math.abs(v) > 100) throw Error('Unknown or invalid companion setting: ' + k); return rules = {...BONDS, ...changes}; }
const TITLES = [[15, 'Renowned'], [8, 'Trusted'], [3, 'Proven']];
const book = (w, x, lord) => { const all = (w.retinue ??= {away: {}, asked: {}, shared: {}, reports: []}).bonds ??= {}; if (all[x]?.lord !== lord) all[x] = {lord, since: w.day, gained: 0, lost: 0, done: 0, led: 0, failed: 0, recent: {}, log: []}; const b = all[x]; if (w.day - b.since >= rules.window) Object.assign(b, {since: w.day, gained: 0, lost: 0}); return b; };

// Move the bond, within its bounds. Returns what it really moved.
export function affect(w, lord, x, delta, why) {
  const a = w.actors[x]; if (!a?.alive || !w.actors[lord]?.alive || !delta) return 0;
  const b = book(w, x, lord), f = w.fealty?.[x], sworn = f?.lord === lord && w.battleCommand?.officers?.[x]?.lord === lord;
  let d = delta > 0 ? Math.min(delta, rules.gain - b.gained) : -Math.min(-delta, rules.loss - b.lost);
  if (delta >= rules.rescued) d = delta; // a life given back is not an errand
  if (sworn) { const was = f.loyalty ?? 50; if (d > 0) d = Math.min(d, Math.max(0, (delta >= rules.rescued ? 100 : rules.ceiling) - was)); f.loyalty = Math.max(0, Math.min(100, was + d)); d = f.loyalty - was; } else if (d) adjustTrust(w, x, lord, d);
  if (d > 0) b.gained += Math.min(d, rules.gain); else b.lost -= d;
  b.log.push({day: w.day, why, change: d}); if (b.log.length > 10) b.log.shift(); return d;
}
// A mission is over and its account has been settled face to face.
export function missionOutcome(w, lord, x, m, result, {led = false} = {}) {
  const a = w.actors[x]; if (!a?.alive || !m || !['success', 'partial', 'failure'].includes(result)) return 0; const b = book(w, x, lord);
  b.done++; if (led) b.led++; if (result === 'failure') b.failed++;
  const likes = NPC_PREFERENCES[a.ambition]?.includes(m.category), hard = (m.difficulty ?? 0) >= rules.hard; let d, why;
  if (result === 'failure') { const wrong = !likes && hard; d = wrong ? rules.unsuited : rules.failure; why = wrong ? 'was sent on work that did not suit them, and failed' : 'failed at "' + m.title + '"'; }
  else { d = rules[result] + (likes ? rules.suited : 0) + (led && result === 'success' ? rules.led : 0); why = (result === 'success' ? 'succeeded at "' : 'did part of "') + m.title + '"' + (led ? ', in command' : '') + ', and had their share'; }
  if ((a.health ?? 100) < 50) { d += rules.harmed; why += '; came back badly hurt'; }
  // the same kind of work again within the window means less each time, and soon nothing
  for (const [k, v] of Object.entries(b.recent)) if (w.day - v.day >= rules.window) delete b.recent[k];
  const again = b.recent[m.templateId]?.times ?? 0; if (d > 0) d = Math.floor(d / 2 ** again); b.recent[m.templateId] = {day: w.day, times: again + 1};
  return affect(w, lord, x, d, why);
}
export const promiseBroken = (w, lord, x, title) => affect(w, lord, x, rules.brokenPromise, 'was called off from "' + title + '" after agreeing to go');
// Left waiting past the agreed day. Days when the lord is on the road, on a mission or a protected absent player never count.
export function waiting(w, lord, x, rec, excused) {
  if (excused || (w.actors[lord]?.accountId && characterAbsent(w, lord))) return 0;
  rec.unmet = (rec.unmet ?? 0) + 1; if (rec.unmet < rules.forsakenAfter) return 0;
  rec.unmet = 0; return affect(w, lord, x, rules.forsaken, 'was left waiting for you');
}
export const rescued = (w, lord, x) => affect(w, lord, x, rules.rescued, 'was ransomed by you');
export function mentoringTick(w) {
  if (w.day % 28) return;
  for (const b of Object.values(w.society?.mentorship?.bonds ?? {})) if (b.status === 'active' && w.battleCommand?.officers?.[b.student]?.lord === b.mentor && w.battleCommand.officers[b.student].status === 'active') affect(w, b.mentor, b.student, rules.mentored, 'is learning from you');
}
export function bondView(w, lord, x) {
  const b = w.retinue?.bonds?.[x]; if (b?.lord !== lord) return null; const good = b.done - b.failed;
  return {title: TITLES.find(([n]) => good >= n)?.[1] ?? null, missions: b.done, led: b.led, failed: b.failed, recent: b.log.slice(-3).reverse()};
}
