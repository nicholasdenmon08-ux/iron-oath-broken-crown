#!/usr/bin/env node
// Picture sheet of the layered figures, drawn by the game's own code from the signed-in route: node scripts/character-bake/sheet.mjs --art DIR --out FILE.png [--body man]
import {writeFileSync} from 'node:fs';
import {startHarness, joinAsNewPlayer} from '../lib/browser-harness.mjs';
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; }; process.env.CHARACTER_ART_DIR = arg('art');
const h = await startHarness({root: new URL('../..', import.meta.url).pathname, width: 1200, height: 900});
try {
  await joinAsNewPlayer(h, 'Aldric North'); const {WARDROBE} = await import('../../apparel.js'), item = t => { const x = WARDROBE[t]; return [x.slot, {type: t, name: x.name, part: x.look.part, mat: x.look.mat}]; }, wear = (...t) => Object.fromEntries(t.map(item));
  const delmont = {house: 'delmont', division: 'fess', charge: 'crescent', colours: {field: '#e8e4d8', other: '#23201d'}}, chosen = {house: 'mcray', division: 'chevron', charge: 'tower', colours: {field: '#2b4f8c', other: '#d4a93a'}};
  const full = [[wear('coat_of_plates', 'nasal_helm', 'vambraces', 'riding_boots', 'arming_sword', 'heater_shield'), delmont, 'Plates and shield'], [wear('mail_hauberk', 'kettle_hat', 'heraldic_surcoat', 'mail_chausses', 'riding_boots', 'war_spear', 'round_shield'), chosen, 'Mail and surcoat'], [wear('coat_of_plates', 'great_helm', 'heraldic_surcoat', 'steel_spaulders', 'gauntlets', 'riding_boots', 'pollaxe'), delmont, 'Great helm, pollaxe'], [wear('padded_gambeson', 'linen_coif', 'travel_cloak', 'belt_pouch', 'riding_boots', 'bearded_axe'), chosen, 'Traveller']];
  const cells = [[{}, null, 'Nothing bought', '3q'], ...Object.keys(WARDROBE).filter(t => !['signet_ring', 'palfrey', 'destrier'].includes(t)).map(t => [wear(t), delmont, WARDROBE[t].name, '3q']), ...full.flatMap(([w, a, n]) => ['front', '3q', 'side'].map(v => [w, a, n, v]))];
  const r = await h.evaluate(`(async()=>{const pd=await import('/paperdoll.js'),cells=${JSON.stringify(cells)},n=9,W=190,H=300,c=document.createElement('canvas');c.width=n*W;c.height=Math.ceil(cells.length/n)*H;const g=c.getContext('2d');g.fillStyle='#2a231c';g.fillRect(0,0,c.width,c.height);const miss=[];
    for(const [i,[worn,heraldry,name,view]] of cells.entries()){const ap={figure:${JSON.stringify(arg('body', 'man'))},worn,heraldry,body:{stage:'adult',height:1}};await pd.figureReady(ap);const x=(i%n)*W,y=Math.floor(i/n)*H;g.save();g.beginPath();g.rect(x,y,W,H);g.clip();const d=pd.drawFigure(g,ap,{x:x+W/2,y:y+268,scale:2.35,view});if(d.kind!=='approved-base-character'||d.unlayeredEquipped.length)miss.push([name,d.kind,d.unlayeredEquipped]);g.restore();g.fillStyle='#f0e4ca';g.font='13px Georgia';g.textAlign='center';g.fillText(name,x+W/2,y+292);}
    return {png:c.toDataURL('image/png').split(',')[1],miss,why:pd.B2D.why,bodies:Object.keys(pd.B2D.kits)};})()`, 120000);
  writeFileSync(arg('out'), Buffer.from(r.png, 'base64')); console.log('bodies', r.bodies, 'why', r.why, 'missing', JSON.stringify(r.miss), 'errors', h.log.slice(0, 4));
} finally { await h.close(); } process.exit(0);
