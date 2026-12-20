import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {createHash} from 'node:crypto';
import {createEventHub} from '../events.js';

const sha = s => createHash('sha256').update(s).digest('hex');
function fakeReqRes(url) {
  const req = new EventEmitter(); req.url = url; req.socket = {setKeepAlive() {}, setTimeout() {}};
  const res = new EventEmitter(); res.chunks = []; res.ended = false;
  res.writeHead = (status, headers) => { res.status = status; res.headers = headers; };
  res.write = c => { res.chunks.push(c); return true; };
  res.end = c => { if (c) res.chunks.push(c); res.ended = true; };
  return {req, res};
}

test('SSE tickets are single-use, expire, and are bound to a live session', () => {
  let t = 1000; const sessions = new Set([sha('tok-a')]);
  const hub = createEventHub({sessionValid: (h, acc) => sessions.has(h) && acc === 'acc-a', getWorld: () => ({day: 3}), now: () => t, ticketTtlMs: 30000});
  const {ticket, expiresIn} = hub.issueTicket('acc-a', 'tok-a');
  assert.match(ticket, /^[a-f0-9]{64}$/); assert.equal(expiresIn, 30);
  assert.ok(!ticket.includes('tok-a'));
  assert.ok(hub.redeem(ticket));
  assert.equal(hub.redeem(ticket), null, 'single use');
  const late = hub.issueTicket('acc-a', 'tok-a').ticket; t += 30001;
  assert.equal(hub.redeem(late), null, 'expired');
  const orphan = hub.issueTicket('acc-a', 'tok-a').ticket; sessions.clear();
  assert.equal(hub.redeem(orphan), null, 'signed out meanwhile');
  assert.equal(hub.redeem('not-a-ticket'), null);
  assert.equal(hub.redeem(undefined), null);
});

test('SSE streams: 401 without a ticket, hello and notices, caps, heartbeat sign-out, closeAll', async () => {
  const sessions = new Set([sha('tok-a'), sha('tok-b')]);
  const hub = createEventHub({sessionValid: h => sessions.has(h), getWorld: () => ({day: 7, clock: {nextTickAt: 99}}), perAccount: 2, global: 3, heartbeatMs: 20});
  const no = fakeReqRes('/events'); hub.open(no.req, no.res);
  assert.equal(no.res.status, 401);
  const open = (acc, tok) => { const x = fakeReqRes('/events?ticket=' + hub.issueTicket(acc, tok).ticket); hub.open(x.req, x.res); return x; };
  const a1 = open('acc-a', 'tok-a');
  assert.equal(a1.res.status, 200); assert.match(a1.res.headers['Content-Type'], /text\/event-stream/); assert.match(a1.res.headers['Cache-Control'], /no-transform/);
  assert.match(a1.res.chunks.join(''), /event: hello\ndata: \{"day":7,"nextTickAt":99\}/);
  const a2 = open('acc-a', 'tok-a');
  assert.equal(open('acc-a', 'tok-a').res.status, 429, 'per-account cap');
  const b1 = open('acc-b', 'tok-b');
  assert.equal(open('acc-b', 'tok-b').res.status, 503, 'global cap');
  hub.send('acc-a', 'notice', {id: 'n-1', severity: 'critical'});
  assert.match(a1.res.chunks.join(''), /event: notice\ndata: \{"id":"n-1","severity":"critical"\}/);
  assert.ok(!b1.res.chunks.join('').includes('n-1'), 'only the account\'s own streams');
  a2.req.emit('close');
  assert.equal(hub.stats().streams, 2);
  await new Promise(r => setTimeout(r, 50));
  assert.match(a1.res.chunks.join(''), /: hb\n\n/);
  sessions.delete(sha('tok-a'));
  await new Promise(r => setTimeout(r, 50));
  assert.equal(a1.res.ended, true, 'stream ends when the session ends'); assert.match(a1.res.chunks.join(''), /event: signedout/);
  hub.closeAll();
  assert.equal(b1.res.ended, true); assert.equal(hub.stats().streams, 0);
});
