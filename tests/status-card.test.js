// Lane 34 regression: after joining, mobile.html writes the arrival story into #status, which sits in normal flow
// before #main. Under the navigation shell the fixed top bar and breadcrumb covered its first lines and the rest pushed
// every page down. The shell must lift a non-empty #status out of flow, below the bar, with a dismiss control.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const html = readFileSync(new URL('../mobile.html', import.meta.url), 'utf8');
const src = readFileSync(new URL('../nav-shell.js', import.meta.url), 'utf8');
const phone = src.slice(src.lastIndexOf('@media (max-width:899px)'));
const px = (css, sel, prop) => {
  const rule = css.match(new RegExp(sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\{([^}]*)\\}'));
  assert.ok(rule, 'rule exists: ' + sel);
  const v = rule[1].match(new RegExp('(?:^|;)' + prop + ':(-?\\d+)px'));
  return v ? Number(v[1]) : null;
};

test('the join story still lands in an accessible live region before the pages', () => {
  assert.match(html, /<p id="status" role="status" aria-live="polite"><\/p>/);
  assert.match(html, /\$\('status'\)\.textContent=d\.story/, 'story text is preserved verbatim');
  assert.ok(html.indexOf('id="status"') < html.indexOf('<main id="main">'));
  assert.match(html, /import\('\/nav-shell\.js\?v=13'\)/, 'shell cache key bumped with the CSS change');
});

test('desktop and map-first: a non-empty #status is a fixed card below the bar and breadcrumb, not in flow', () => {
  assert.match(src, /body\.ioShell #status:not\(:empty\)\{position:fixed;/);
  assert.match(src, /body\.ioShell #status:empty\{position:absolute;width:1px;height:1px;/, 'empty: takes no space but stays rendered for announcements');
  assert.doesNotMatch(src, /#status[^{~ ,>+]*\{[^}]*display:none/, 'never display:none the live region itself');
  const barDesk = px(src, '.ioTop', 'height'), crumbTop = px(src, '.ioCrumb', 'top'), crumbH = px(src, '.ioCrumb', 'height');
  assert.ok(px(src, 'body.ioShell #status:not(:empty)', 'top') >= crumbTop + crumbH && crumbTop >= barDesk, 'desktop card clears bar + breadcrumb');
  assert.ok(px(src, 'body.ioShell #status:not(:empty)', 'left') >= px(src, '.ioRail', 'width'), 'desktop card clears the rail');
  const mfCrumb = src.match(/body\.ioMapFirst \.ioCrumb\{top:(\d+)px;[^}]*height:(\d+)px/);
  assert.ok(px(src, 'body.ioMapFirst #status:not(:empty)', 'top') >= Number(mfCrumb[1]) + Number(mfCrumb[2]), 'map-first card clears the floating crumb');
  assert.ok(px(src, 'body.ioMapFirst #status:not(:empty)', 'left') >= 64, 'map-first card clears the icon rail');
});

test('phone (max-width 899px): the card clears the 52px bar and crumb, spans the screen and the close button sits inside it', () => {
  assert.ok(phone.startsWith('@media (max-width:899px)'));
  const top = px(phone, 'body.ioShell #status:not(:empty),body.ioMapFirst #status:not(:empty)', 'top');
  assert.equal(px(phone, '.ioTop', 'height'), 52);
  assert.equal(px(phone, 'body.ioShell #status:not(:empty),body.ioMapFirst #status:not(:empty)', 'left'), 10);
  assert.equal(px(phone, 'body.ioShell #status:not(:empty),body.ioMapFirst #status:not(:empty)', 'right'), 10);
  const xTop = px(phone, '.ioStatusX,body.ioMapFirst .ioStatusX', 'top');
  assert.ok(xTop > top && xTop < top + 40, 'close button inside the card');
  const pCrumb = phone.match(/\.ioCrumb\{display:flex;position:fixed;top:(\d+)px;[^}]*height:(\d+)px/);
  assert.ok(px(phone, 'body.ioShell #status:not(:empty),body.ioMapFirst #status:not(:empty)', 'top') >= Number(pCrumb[1]) + Number(pCrumb[2]), 'phone card clears bar + crumb');
});

test('the card can be dismissed with a labelled button that clears the message', () => {
  assert.match(src, /nav\.statusX = h\('button', 'ioStatusX', document\.body, icon\('close'\)\); nav\.statusX\.type = 'button'; nav\.statusX\.setAttribute\('aria-label', 'Dismiss message'\)/);
  assert.match(src, /nav\.statusX\.onclick = \(\) => \{ const st = \$\('status'\); if \(st\) st\.textContent = ''; \};/);
  assert.match(src, /body\.ioShell #status:empty~\.ioStatusX\{display:none\}/, 'no orphan close button when there is no message');
});
