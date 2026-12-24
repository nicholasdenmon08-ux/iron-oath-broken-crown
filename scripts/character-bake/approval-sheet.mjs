#!/usr/bin/env node
// A numbered sheet of the exact player figure files in docs/character-art-manifest.md, for a person to approve or refuse by number.
// Every file is checked against its approved-list hash first. The pictures are private: write the sheet outside the repository.
//   node scripts/character-bake/approval-sheet.mjs --art DIR --out DIR
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {findChrome} from '../lib/browser-harness.mjs';
const arg = k => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : null; }, art = arg('art'), out = arg('out') && resolve(arg('out')), repo = new URL('../..', import.meta.url).pathname;
if (!art || !out || out.startsWith(resolve(repo))) { console.error('--art DIR and --out DIR (outside the repository) are required'); process.exit(2); }
const rows = [...readFileSync(join(repo, 'docs/character-art-manifest.md'), 'utf8').matchAll(/^\| ((?:man|woman)\/\S+) \| (\d+) \| `([0-9a-f]{64})` \|$/gm)].map((m, i) => ({n: i + 1, file: m[1], bytes: +m[2], sha: m[3]}));
for (const r of rows) { const b = readFileSync(join(art, r.file)); if (b.length !== r.bytes || createHash('sha256').update(b).digest('hex') !== r.sha) throw Error('does not match the list: ' + r.file); r.b64 = b.toString('base64'); }
mkdirSync(out, {recursive: true}); const tmp = mkdtempSync(join(tmpdir(), 'iron-sheet-'));
for (const who of ['man', 'woman']) {
  const mine = rows.filter(r => r.file.startsWith(who + '/')), spec = JSON.parse(Buffer.from(mine.find(r => r.file.endsWith('.json')).b64, 'base64')), pics = mine.filter(r => r.file.endsWith('.webp')), cols = 7, tall = Math.ceil((pics.length + 3) / cols) * 330 + 130;
  const html = `<meta charset=utf-8><style>body{margin:0;padding:24px;background:#1b1714;color:#efe6d2;font:16px Georgia}h1{margin:0 0 4px;font-size:26px}p{margin:0 0 16px}main{display:grid;grid-template-columns:repeat(${cols},1fr);gap:10px}figure{margin:0;background:#3a322a;border:1px solid #6d5a3a;height:318px;text-align:center}canvas{height:262px;max-width:100%;object-fit:contain}b{font-size:22px;color:#f1c668}figcaption{font-size:14px;line-height:1.2}</style><h1>Iron Oath: ${who}'s figure, files ${mine[0].n} to ${mine.at(-1).n}</h1><p>Each numbered file is shown worn on the plain figure. ${mine.filter(r => r.file.endsWith('.json')).map(r => 'No. ' + r.n + ' (' + r.file + ') is a list of positions, with no picture.').join('')} "Together" cells are examples, not extra files. Source: System G6, CC0.</p><main></main><script>
const S=${JSON.stringify(spec)},P=${JSON.stringify(pics.map(({n, file, b64}) => ({n, file, b64})))},[W,H]=S.spec.frame,row=1;
const load=p=>new Promise((r,j)=>{const i=new Image();i.onload=()=>r(i);i.onerror=()=>j(Error(p.file));i.src='data:image/webp;base64,'+p.b64;});
(async()=>{for(const p of P)p.img=await load(p);const base=P.find(p=>p.file.endsWith('/base.webp')),byFile=f=>P.find(p=>p.file.endsWith('/'+f));
const draw=(keys,title,n)=>{const c=document.createElement('canvas');c.width=W;c.height=H;const g=c.getContext('2d'),parts=[[12,base.img,S.baseBox],...keys.map(k=>[S.layers[k].z,byFile(S.layers[k].file).img,S.layers[k].box])].sort((a,b)=>a[0]-b[0]);for(const[,i,[x,y,w,h]]of parts)g.drawImage(i,0,row*h,w,h,x,y,w,h);const f=document.createElement('figure');f.append(c);f.insertAdjacentHTML('beforeend','<figcaption>'+(n?'<b>'+n+'</b> ':'')+title+'</figcaption>');document.querySelector('main').append(f);};
for(const p of P){const name=p.file.split('/')[1],k=Object.keys(S.layers).find(k=>S.layers[k].file===name);if(p!==base&&!k)throw Error('unplaced '+p.file);draw(p===base?[]:[k],name.replace('.webp',''),p.n);}
const L=Object.keys(S.layers),pick=(...a)=>a.map(x=>L.find(k=>S.layers[k].file===x+'.webp')).filter(Boolean);
draw(pick('torso-tunic','legs-hose-wool','feet-shoe','accessory-belt'),'Together: townsperson');draw(pick('torso-gambeson','legs-hose-wool','feet-shoe','head-kettle','main-spear','off-round'),'Together: spearman');draw(pick('torso-plates','legs-hose-mail','feet-boot','arms-bracer-steel','hands-glove-steel','shoulders-pauldron-steel','head-nasal','main-sword','off-heater'),'Together: knight');
document.title='done';})().catch(e=>{document.body.textContent='FAILED '+e.message;});</script>`;
  const page = join(tmp, who + '.html'), png = join(out, 'character-art-approval-' + who + '.png'); writeFileSync(page, html);
  execFileSync(findChrome(), ['--headless=new', '--user-data-dir=' + join(tmp, 'p-' + who), '--no-first-run', '--hide-scrollbars', '--window-size=1500,' + tall, '--virtual-time-budget=15000', '--screenshot=' + png, 'file://' + page], {stdio: 'ignore', timeout: 90000}); console.log(png);
}
try { rmSync(tmp, {recursive: true, force: true}); } catch {}
console.log(rows.length + ' files, all matching the list');
