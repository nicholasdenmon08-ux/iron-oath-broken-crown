// A character's own story (Sprint 141, phase 7), read from what other systems already record: the chronicle, the companies they led
// and the positions they served. Nothing is stored here. Only the signed-in character's own story is built, and lineage that is
// concealed from them is left out by the caller (heir-privacy.js).
import {displayName} from './npc-identity.js';
import {hiddenHeirs} from './heir-privacy.js';

// Events touching a concealed heir are dropped before any name is put into words.
const shown = (w, viewer, events) => { const hidden = hiddenHeirs(w, viewer); return events.filter(e => ![e.actor, ...(e.related ?? [])].some(p => hidden.has(p))); };

export const STORY_LENGTH = 40;
export function sentence(w, e, viewer) {
  const who = id => id === viewer ? 'you' : w.actors[id] ? displayName(w, w.actors[id]) : 'someone';
  const realm = id => w.regions[id]?.name ?? 'another kingdom', mine = e.actor === viewer, name = mine ? 'You' : e.name ?? who(e.actor);
  const other = who((e.related ?? []).find(p => p !== viewer) ?? e.actor);
  switch (e.type) {
    case 'birth': return mine ? 'You were born.' : name + ' was born.';
    case 'death': return name + ' died.';
    case 'coming-of-age': return name + ' came of age.';
    case 'marriage': return mine ? 'You married ' + other + '.' : (e.related ?? []).includes(viewer) ? 'You married ' + name + '.' : name + ' married ' + other + '.';
    case 'war-declared': return name + ' declared war on ' + realm(e.to) + (e.cause ? ', ' + e.cause : '') + '.';
    case 'peace-made': return name + ' made peace between ' + realm(e.from) + ' and ' + realm(e.to) + '.';
    case 'oath-broken': return name + ' broke faith with ' + realm(e.to) + (e.what ? ': ' + e.what : '') + '.';
    case 'kingdom-occupied': return name + ' took ' + realm(e.region) + ' by force of arms.';
    case 'kingdom-freed': return realm(e.region) + ' was freed by ' + (mine ? 'your hand' : name) + '.';
    case 'throne-taken': return name + ' took the throne of ' + realm(e.region) + '.';
    case 'levy-answered': return name + ' answered a call to arms.';
    case 'accord-redress': case 'accord-trade': case 'accord-peace': case 'accord-defence':
      return name + ' agreed ' + ({redress: 'redress', trade: 'a trade agreement', peace: 'a pact of peace', defence: 'a defence alliance'})[e.type.slice(7)] + ' between ' + realm(e.from) + ' and ' + realm(e.to) + '.';
    default: return null; // routine events (marches, musters) are not part of anyone's story
  }
}

export function story(w, id) {
  const a = w.actors[id]; if (!a) return {lines: [], family: []};
  const events = shown(w, id, w.chronicles?.events ?? []), lines = [], seen = new Set();
  const add = (day, text) => { if (!text || seen.has(day + text)) return; seen.add(day + text); lines.push({day, text}); };
  for (const e of events) if (e.actor === id || e.related?.includes(id)) add(e.day, sentence(w, e, id));
  for (const c of Object.values(a.companies ?? {})) for (const h of c.honours) if (h.result === 'victory' || h === c.honours[0]) add(h.day, (c.name ?? 'Your men') + (h.result === 'victory' ? ' won ' : ' first stood in battle at ') + h.title + (h.lost ? ', losing ' + h.lost + ' of ' + h.men : '') + '.');
  for (const c of a.fallenCompanies ?? []) add(c.ended, c.name + ' was destroyed at ' + c.last + ' after ' + c.fought + (c.fought === 1 ? ' battle.' : ' battles.'));
  for (const r of a.service_record ?? []) add(r.day, (r.ended === 'completed' ? 'You served out your term as ' + r.profession.replaceAll('_', ' ') + ' with ' : 'You were dismissed as ' + r.profession.replaceAll('_', ' ') + ' by ') + r.employer + '.');
  return {lines: lines.sort((x, y) => y.day - x.day).slice(0, STORY_LENGTH), renown: a.renown ?? 0};
}

// The family's events in words, for the family chronicle.
export const inWords = (w, events, viewer) => shown(w, viewer, events).map(e => ({day: e.day, text: sentence(w, e, viewer)})).filter(e => e.text);
