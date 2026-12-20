#!/usr/bin/env node
// Rowan's scheduled decision runner (Rowan Autonomous Player, v0.40). Runs anywhere with Node 22+: a cron job,
// a RunPod pod, a GitHub Action. It never needs the developer's Mac and never touches a browser or the shell.
//
//   ROWAN_AGENT_TOKEN=rwa_...  IRON_OATH_BASE=https://...  node scripts/rowan-agent.mjs [--dry-run] [--max-actions 3]
//                                                          [--decider https://decider.example/decide]
//
// Secrets come from the environment only (never arguments or files), and the token is never printed, logged,
// or sent anywhere except IRON_OATH_BASE. Each run: read /agent/context; stop if paused or out of budget;
// choose at most --max-actions actions with a transparent policy (or ask a pluggable decider); send each with
// an X-Agent-Reason that lands in Rowan's journal. The server enforces every limit again regardless.
//
// The decider hook: POST {context, allowed} to --decider (or ROWAN_DECIDER_URL) and receive
// {actions:[{path, body, reason}], notes:[{topic, subject, text}]}. Optional ROWAN_DECIDER_TOKEN is sent to the
// decider as its own bearer token; the game token is never sent to the decider. Decider actions are checked
// against the same allowlist before they reach the game. If the decider fails, the built-in policy decides.

export const ALLOWED_ACTIONS = Object.freeze(['/personal-travel', '/road-encounter', '/venue', '/settlement-interior', '/tavern-conversation',
  '/trade', '/economy', '/property', '/enterprise', '/society', '/knowledge', '/career', '/livelihood', '/decide', '/branch', '/abandon',
  '/equip', '/wardrobe', '/heal', '/train', '/craft-item', '/production-chain', '/hospitality', '/notices/read']);
export const RESERVE = 120;           // Rowan never lets his purse fall below this (the library oath comes first)
const PEACEFUL = ['investigate', 'mediate', 'negotiate', 'study', 'assist', 'organize', 'practice', 'escort', 'diplomacy'];
const PLACE_PREFERENCE = ['library', 'religious', 'tavern', 'city', 'village', 'fortress', 'fiefdom'];

// ---------- the built-in policy: scholarly, honourable, cautious with money, loyal to the library oath ----------
export function choose(ctx, {max = 3} = {}) {
  const out = [], notes = [];
  if (ctx.paused?.paused) return {actions: [], notes, stop: 'paused by ' + ctx.paused.by};
  const lim = ctx.limits ?? {}, use = ctx.usage ?? {};
  const actionsLeft = Math.min((lim.actionsPerHour ?? 0) - (use.thisHour ?? 0), (lim.actionsPerGameDay ?? 0) - (use.thisGameDay ?? 0));
  if (actionsLeft <= 0) return {actions: [], notes, stop: 'activity limit reached for now'};
  const goldLeft = Math.min(lim.actionGold ?? 0, (lim.dailyGold ?? 0) - (use.goldToday ?? 0), (ctx.self?.gold ?? 0) - RESERVE);
  const afford = n => n <= goldLeft;
  const today = (ctx.journal ?? []).filter(e => e.day === ctx.day && e.kind === 'action');
  const did = (path, key, value) => today.some(e => e.path === path && (key ? e.body?.[key] === value : true));
  const loc = ctx.location ?? {}, here = loc.place, places = ctx.nearby?.places ?? [];
  const visited = new Set((ctx.memory ?? []).filter(n => n.topic === 'place' && n.subject).map(n => n.subject));
  const push = (path, body, reason) => { if (out.length < Math.min(max, actionsLeft)) out.push({path, body, reason}); };

  if (here && loc.venue && !visited.has(here) && loc.name)
    notes.push({topic: 'place', subject: here, text: `Visited ${loc.name} (${loc.venue}) on day ${ctx.day}.`});
  if (loc.encounter) { push('/road-encounter', {choice: 'listen'}, 'A traveller stops me on the road; I listen before I judge.'); return {actions: out, notes}; }
  if (loc.journey) return {actions: out, notes, stop: 'on the road to ' + (loc.journey.to ?? 'my destination')};

  // letters first: courtesy is owed before curiosity
  const letter = ctx.letters?.unread?.[0];
  if (letter) {
    push('/society', {system: 'correspondence', action: 'read', letter: letter.id}, `A letter from ${letter.fromName ?? 'a correspondent'} awaits; I read what is sent to me.`);
    if (afford(1)) push('/society', {system: 'correspondence', action: 'send', to: letter.from, template: 'reply', replyTo: letter.id, choices: {answer: 'thanks'}}, 'An honest correspondent answers promptly.');
  }
  // missions: only peaceful dispatches he can pay for without touching the library's reserve, one at a time
  const mine = ctx.obligations?.missions ?? [];
  if (!mine.length) {
    const m = (ctx.openMissions ?? []).find(m => (m.approaches ?? []).some(a => PEACEFUL.includes(a)) && afford(m.cost?.gold ?? 0) && !(m.cost?.soldiers > 0));
    if (m) push('/decide', {missionId: m.id, decision: 'accept', approach: m.approaches.find(a => PEACEFUL.includes(a)), soldiers: 0}, `A dispatch I can answer by counsel rather than force: ${m.title ?? m.id}.`);
  }
  // the venue he is in
  if ((loc.venue === 'library' || loc.venue === 'religious') && afford(2) && !did('/venue', 'action', 'research')) push('/venue', {action: 'research'}, loc.venue === 'library' ? 'A library is for reading: I study while I am here.' : 'The abbey keeps a scriptorium; I read there for an offering.');
  if (loc.venue === 'tavern' && (ctx.self?.food ?? 0) < 30 && afford(3) && !did('/venue', 'action', 'meal')) push('/venue', {action: 'meal'}, 'Provisions are low; a plain meal before I travel on.');
  // explore: the nearest kind of place he has not yet seen, libraries and abbeys first
  if (!did('/personal-travel') && (ctx.self?.food ?? 0) >= 10) {
    const rank = p => { const i = PLACE_PREFERENCE.indexOf(p.type); return i < 0 ? 99 : i; };
    const next = places.filter(p => p.id !== here && !visited.has(p.id)).sort((a, b) => rank(a) - rank(b) || a.id.localeCompare(b.id))[0]
      ?? (ctx.nearby?.neighbouringTowns ?? []).filter(p => !visited.has(p.id)).map(p => ({...p, type: 'town in ' + p.region}))[0];
    if (next) {
      push('/personal-travel', {destination: next.id}, `I have not yet seen ${next.name} (${next.type}); a Keeper of History should know the land.`);
      notes.push({topic: 'plan', subject: next.id, text: `Set out for ${next.name} on day ${ctx.day}.`});
    }
  }
  return {actions: out, notes};
}

// ---------- plumbing ----------
export function validateBase(base) {
  let u; try { u = new URL(base); } catch { throw Error('IRON_OATH_BASE is not a URL'); }
  const local = ['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname);
  if (u.protocol !== 'https:' && !(local && u.protocol === 'http:')) throw Error('IRON_OATH_BASE must use https (http only for localhost)');
  return u.origin;
}
const redact = (s, token) => token ? String(s).split(token).join('[token]') : String(s);
const sanitizeDecision = d => ({
  actions: (Array.isArray(d?.actions) ? d.actions : []).filter(a => a && ALLOWED_ACTIONS.includes(a.path) && a.body && typeof a.body === 'object' && !Array.isArray(a.body))
    .map(a => ({path: a.path, body: a.body, reason: String(a.reason ?? 'decided by Rowan').slice(0, 240)})),
  notes: (Array.isArray(d?.notes) ? d.notes : []).filter(n => n && typeof n.text === 'string').slice(0, 5)
});

export async function runOnce({env = process.env, argv = process.argv.slice(2), fetchImpl = fetch, log = console.log} = {}) {
  const flag = k => argv.includes('--' + k), arg = (k, d) => { const i = argv.indexOf('--' + k); return i >= 0 ? argv[i + 1] : d; };
  if (argv.some(a => /^rwa_/.test(a))) throw Error('Never pass the agent token as an argument; use ROWAN_AGENT_TOKEN');
  const token = env.ROWAN_AGENT_TOKEN, base = validateBase(env.IRON_OATH_BASE ?? '');
  if (!/^rwa_[a-f0-9]{64}$/.test(token ?? '')) throw Error('ROWAN_AGENT_TOKEN is missing or malformed');
  const max = Math.max(0, Math.min(10, Number(arg('max-actions', 3)) || 0)), dry = flag('dry-run');
  const decider = arg('decider', env.ROWAN_DECIDER_URL);
  const api = async (path, body, reason) => {
    const res = await fetchImpl(base + path, {method: body === undefined ? 'GET' : 'POST', redirect: 'error',
      headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + token, ...(reason ? {'X-Agent-Reason': reason.replace(/[^\x20-\x7e]/g, ' ')} : {})},
      ...(body === undefined ? {} : {body: JSON.stringify(body)})});
    let data = null; try { data = await res.json(); } catch {}
    return {status: res.status, data};
  };
  const say = m => log(redact(m, token));
  const ctx = await api('/agent/context');
  if (ctx.status === 401) throw Error('agent token refused (expired or revoked)');
  if (ctx.status !== 200) throw Error('context unavailable: HTTP ' + ctx.status);
  if (ctx.data.paused?.paused) { say(`Rowan is paused (${ctx.data.paused.by}); nothing to do.`); return {paused: true, acted: 0}; }
  let decision = null;
  if (decider) {
    try {
      validateBase(decider);
      const r = await fetchImpl(decider, {method: 'POST', redirect: 'error', headers: {'Content-Type': 'application/json', ...(env.ROWAN_DECIDER_TOKEN ? {Authorization: 'Bearer ' + env.ROWAN_DECIDER_TOKEN} : {})},
        body: JSON.stringify({context: ctx.data, allowed: ALLOWED_ACTIONS, reserve: RESERVE, maxActions: max})});
      if (r.ok) decision = sanitizeDecision(await r.json()); else say('decider answered HTTP ' + r.status + '; using the built-in policy');
    } catch (e) { say('decider unavailable (' + e.message + '); using the built-in policy'); }
  }
  decision ??= choose(ctx.data, {max});
  if (decision.stop) say('Rowan rests: ' + decision.stop);
  let acted = 0;
  for (const n of decision.notes ?? []) {
    if (dry) { say('[dry run] note: ' + n.text); continue; }
    await api('/agent/memory', {op: 'add', topic: n.topic ?? 'other', subject: n.subject, text: n.text});
  }
  for (const a of (decision.actions ?? []).slice(0, max)) {
    if (dry) { say(`[dry run] ${a.path} ${JSON.stringify(a.body)} — ${a.reason}`); continue; }
    const r = await api(a.path, a.body, a.reason);
    say(`${a.path} -> ${r.status}${r.data?.error ? ' (' + r.data.error + ')' : ''} — ${a.reason}`);
    if (r.status === 423) { say('Rowan is now paused; stopping.'); return {paused: true, acted}; }
    if (r.status === 429 || r.status === 401 || r.status === 403) break;
    if (r.status === 200) acted++;
  }
  return {paused: false, acted};
}

if (import.meta.url === `file://${process.argv[1]}`) {
  runOnce().then(r => { process.exitCode = 0; if (r.acted === 0 && !r.paused) console.log('No action taken this run.'); })
    .catch(e => { console.error('rowan-agent: ' + (process.env.ROWAN_AGENT_TOKEN ? String(e.message).split(process.env.ROWAN_AGENT_TOKEN).join('[token]') : e.message)); process.exitCode = 2; });
}
