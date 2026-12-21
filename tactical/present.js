// Read-time presentation of a tactical battle for the player (lane #11, display text only).
//
// The simulation names generated people by registry label ("Yamamah inhabitant 1") and builds formation names
// from the owner's first word ("Yamamah's levies"), and battle events quote those labels. npc-identity.js
// displayName gives every registry-labelled person the name every other view already shows. This module rewrites
// only what is SENT to the client: the stored battle state, its log, the result and the world are never changed,
// so saves, replays and seeds are untouched (as d18e4b4 did for dialogue).
import {displayName, isRegistryName, humanize} from '../npc-identity.js';

// The display name of each stored formation, commander and officer name in this battle.
export function nameMap(w, state) {
  const map = new Map();
  for (const u of state?.units ?? []) {
    const owner = w.actors?.[u.owner];
    if (owner && isRegistryName(owner.name)) {
      const stored = String(owner.name).split(' ')[0], shown = String(displayName(w, owner)).split(' ')[0];
      if (u.name.startsWith(stored + "'s ")) map.set(u.name, shown + u.name.slice(stored.length));
    }
    for (const p of [u.commander, u.officer]) { const a = p && w.actors?.[p.id]; if (a && isRegistryName(p.name)) map.set(p.name, displayName(w, a)); }
  }
  return map;
}
// Replace stored names in a sentence, longest first so "Yamamah inhabitant 12" never matches as "… 1".
export function sayWith(w, map) {
  const keys = [...map.keys()].sort((a, b) => b.length - a.length);
  return text => {
    if (typeof text !== 'string') return text;
    let out = text; for (const k of keys) out = out.split(k).join(map.get(k));
    return humanize(w, out);
  };
}
// A tactical view (engine tacticalView output) with display names. Returns a new object.
export function presentView(w, state, view) {
  if (!view) return view;
  const map = nameMap(w, state), say = sayWith(w, map), person = p => p ? {...p, name: map.get(p.name) ?? say(p.name)} : p;
  return {...view,
    units: view.units.map(u => ({...u, name: map.get(u.name) ?? say(u.name), commander: person(u.commander), officer: person(u.officer)})),
    log: (view.log ?? []).map(l => ({...l, events: l.events.map(say)}))};
}
// A settled battle's result with display names in its summary and named fates.
export function presentResult(w, state, result) {
  if (!result) return result;
  const say = sayWith(w, nameMap(w, state));
  return {...result, summary: say(result.summary), fates: (result.fates ?? []).map(f => ({...f, name: say(f.name)}))};
}
