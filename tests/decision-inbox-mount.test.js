// Lane #65: the "Decisions awaiting you" inbox must appear whichever finishes first - /decisions or nav-shell
// creating the "Pending decisions" section - and must never be mounted twice. Minimal fake DOM, no browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {mountDecisionInbox} from '../decision-inbox-client.js';

class El {
  constructor(tag) { this.tag = tag; this.nodeType = 1; this.className = ''; this.dataset = {}; this.children = []; this.textContent = ''; this.attrs = {}; }
  append(...c) { for (const x of c) { this.children.push(x); x.parent = this; } fire(this); }
  remove() { if (this.parent) { this.parent.children = this.parent.children.filter(x => x !== this); this.parent = null; } }
  setAttribute(k, v) { this.attrs[k] = v; }
  all(sel) { const cls = sel.replace(/^\./, ''); return this.children.flatMap(c => [...(c.className.split(' ').includes(cls) ? [c] : []), ...c.all(sel)]); }
  querySelector(sel) { return this.all(sel)[0] ?? null; }
}
let observers = [];
const fire = main => { for (const o of [...observers]) if (o.target === main) o.cb(); };
class FakeMO { constructor(cb) { this.cb = cb; } observe(t) { this.target = t; observers.push(this); } disconnect() { observers = observers.filter(o => o !== this); } }
globalThis.MutationObserver = FakeMO;
globalThis.document = {createElement: t => new El(t), querySelector: () => null};

const view = {day: 5, count: 1, items: [{title: 'An offer', urgency: 'normal', dueDay: 9, link: {page: 'Market'}}]};
const section = main => { const s = new El('section'); s.dataset.page = 'Pending decisions'; main.append(s); return s; };
const inboxes = s => s.all('.ioDecisionInbox').length;
const tick = () => new Promise(r => setTimeout(r, 0));

test('section first, inbox second: mounts immediately', async () => {
  const main = new El('main'), s = section(main);
  await mountDecisionInbox({api: async () => view, main, navigate() {}});
  assert.equal(inboxes(s), 1);
});

test('inbox first, section second: mounts when the section is created', async () => {
  const main = new El('main');
  await mountDecisionInbox({api: async () => view, main, navigate() {}});
  assert.equal(observers.length, 1, 'waiting for the section');
  const s = section(main); await tick();
  assert.equal(inboxes(s), 1);
  assert.equal(observers.length, 0, 'watcher released once mounted');
});

test('idempotent: repeated mounts and a late section never produce two inboxes', async () => {
  const main = new El('main');
  await mountDecisionInbox({api: async () => view, main, navigate() {}});
  await mountDecisionInbox({api: async () => view, main, navigate() {}});
  assert.equal(observers.length, 1, 'one watcher per main');
  const s = section(main); await tick();
  await mountDecisionInbox({api: async () => view, main, navigate() {}});
  assert.equal(inboxes(s), 1);
});

test('a failed /decisions mounts nothing and leaves no watcher', async () => {
  const main = new El('main');
  assert.equal(await mountDecisionInbox({api: async () => { throw Error('x'); }, main, navigate() {}}), null);
  assert.equal(observers.length, 0);
});

test('cache keys were bumped together', () => {
  assert.match(readFileSync(new URL('../integration-ui.js', import.meta.url), 'utf8'), /decision-inbox-client\.js\?v=2/);
  assert.match(readFileSync(new URL('../mobile.html', import.meta.url), 'utf8'), /integration-ui\.js\?v=0\.40\.(9[4-9]|1[01][0-9])/);
});
