// Market as goods cards (#21 functional UX). The regional market was a goods drop-down, a number box and bare
// "Buy"/"Sell" buttons: the default good was not obvious, the price was unknown until after the press, and a trade
// the market could not take failed with "trade unavailable". Each good is now a card with what the market holds,
// what you carry, the real price of the lot (market-price.js, the one price list the server uses) and Buy/Sell
// buttons that say what they will do, disabled with the reason when the server's own rule would refuse them.
// The server still decides every trade (world.js trade()); this only mirrors its checks.
import {marketQuote} from './market-price.js';

const LOTS = [1, 5, 10, 25];
let lot = 1; // remembered across the re-render that follows a trade

// Mirrors world.js trade(): the good exists, the lot is a positive whole number, the stock or your pack holds it,
// and the buyer (you, or the regional treasury when you sell) can pay. Pure.
export function tradeCheck(region, actor, good, count, buy) {
  if (!region?.market || !Object.hasOwn(region.market, good)) return {ok: false, cost: 0, why: 'This market does not trade ' + good + '.'};
  if (!Number.isInteger(count) || count < 1) return {ok: false, cost: 0, why: 'Choose how many to trade.'};
  const stock = region.market[good] ?? 0, carried = actor?.inventory?.[good] ?? 0;
  if (buy && stock < count) return {ok: false, cost: 0, why: 'The market holds only ' + stock + ' ' + good + '.'};
  if (!buy && carried < count) return {ok: false, cost: 0, why: carried ? 'You carry only ' + carried + ' ' + good + '.' : 'You carry no ' + good + ' to sell.'};
  const cost = marketQuote(region, good, count, buy);
  if (buy && (actor?.gold ?? 0) < cost) return {ok: false, cost, why: 'You have ' + (actor?.gold ?? 0) + ' gold; ' + count + ' ' + good + ' cost ' + cost + '.'};
  if (!buy && (region.treasury ?? 0) < cost) return {ok: false, cost, why: 'The regional treasury holds only ' + (region.treasury ?? 0) + ' gold and cannot pay ' + cost + '.'};
  return {ok: true, cost, why: null};
}

const GLYPH = {food: '\u{1F35E}', wood: '\u{1FAB5}', iron: '\u2692', wool: '\u{1F411}', slate: '\u25A7', grain: '\u{1F33E}', salt: '\u2744', fish: '\u{1F41F}', cloth: '\u{1F9F5}', stone: '\u25A7', tools: '\u{1F528}'};

export function marketCards(ctx, section) {
  const {s, api, button} = ctx;
  const region = s.region;
  if (!document.getElementById('ioMarketCss')) { const st = document.createElement('style'); st.id = 'ioMarketCss'; st.textContent = MARKET_STYLES; document.head.append(st); }
  if (!section || !region?.market || (s.actor?.age ?? 0) < 18) return;
  const old = [...section.querySelectorAll(':scope > button')].filter(b => ['Buy', 'Sell'].includes(b.textContent.trim()));
  if (old.length !== 2) return; // the classic form changed: leave it alone rather than guess
  const goodsSelect = section.querySelector(':scope > select'), qtyLabel = section.querySelector(':scope > label');
  const box = document.createElement('div'); box.className = 'ioCard ioMarket';
  const h = document.createElement('h3'); h.className = 'ioHeading'; h.textContent = 'Trade at the ' + (region.name ?? 'regional') + ' market'; box.append(h);
  const purse = document.createElement('p'); purse.className = 'ioNote'; purse.textContent = 'You have ' + (s.actor.gold ?? 0) + ' gold. Prices rise as stock runs low; each unit of a lot is priced in turn.'; box.append(purse);
  const lots = document.createElement('div'); lots.className = 'ioLots'; lots.setAttribute('role', 'radiogroup'); lots.setAttribute('aria-label', 'How many to trade');
  const lab = document.createElement('span'); lab.textContent = 'Lot size'; lots.append(lab);
  const grid = document.createElement('div'); grid.className = 'ioGoods';
  const paint = () => {
    for (const b of lots.querySelectorAll('button')) { const on = Number(b.dataset.n) === lot; b.setAttribute('aria-checked', String(on)); b.classList.toggle('on', on); }
    for (const card of grid.children) {
      const good = card.dataset.good;
      for (const b of card.querySelectorAll('button[data-side]')) {
        const buy = b.dataset.side === 'buy', c = tradeCheck(region, s.actor, good, lot, buy);
        b.textContent = (buy ? 'Buy ' : 'Sell ') + lot + (c.cost ? (buy ? ' for ' : ' for +') + c.cost + ' gold' : '');
        b.disabled = !c.ok; b.title = c.why ?? ''; if (c.why) b.setAttribute('aria-describedby', card.id + '-why'); else b.removeAttribute('aria-describedby');
      }
      const reasons = [tradeCheck(region, s.actor, good, lot, true), tradeCheck(region, s.actor, good, lot, false)].filter(c => !c.ok).map(c => c.why);
      const why = card.querySelector('.ioWhy'); why.textContent = reasons.join(' '); why.hidden = !reasons.length;
    }
  };
  for (const n of LOTS) { const b = document.createElement('button'); b.type = 'button'; b.setAttribute('role', 'radio'); b.dataset.n = n; b.textContent = String(n); b.onclick = () => { lot = n; paint(); }; lots.append(b); }
  for (const [good, stock] of Object.entries(region.market)) {
    const card = document.createElement('article'); card.className = 'ioGood'; card.dataset.good = good; card.id = 'ioGood-' + good.replace(/\W+/g, '-');
    const head = document.createElement('h3'); const g = document.createElement('span'); g.className = 'ioGoodGlyph'; g.setAttribute('aria-hidden', 'true'); g.textContent = GLYPH[good] ?? '\u25C6'; head.append(g, ' ' + good.charAt(0).toUpperCase() + good.slice(1)); card.append(head);
    const facts = document.createElement('p'); facts.className = 'ioGoodFacts';
    const unitBuy = stock > 0 ? marketQuote(region, good, 1, true) : null, unitSell = marketQuote(region, good, 1, false);
    facts.textContent = 'Market ' + stock + ' · You carry ' + (s.actor.inventory?.[good] ?? 0) + ' · ' + (unitBuy ? unitBuy + ' gold to buy one, ' : '') + unitSell + ' to sell one';
    card.append(facts);
    const row = document.createElement('div'); row.className = 'ioGoodActs'; card.append(row);
    for (const buy of [true, false]) {
      const run = () => api('/trade', {good, count: lot, buy});
      const b = button(row, buy ? 'Buy' : 'Sell', run);
      if (window.ioAct) b.onclick = () => window.ioAct(b, run, {label: (buy ? 'Buy ' : 'Sell ') + lot + ' ' + good}); // the lot chosen at the press
      b.dataset.side = buy ? 'buy' : 'sell'; b.dataset.ioKey = (buy ? 'buy:' : 'sell:') + good;
      if (buy) b.classList.add('primary');
    }
    const why = document.createElement('p'); why.className = 'ioNote ioWhy'; why.id = card.id + '-why'; card.append(why);
    grid.append(card);
  }
  box.append(lots, grid);
  old[0].before(box);
  for (const b of old) b.remove();
  // the drop-down and number now only choose a caravan's cargo: say so
  if (goodsSelect && qtyLabel) {
    const cara = document.createElement('div'); cara.className = 'ioCard'; const ch = document.createElement('h3'); ch.className = 'ioHeading'; ch.textContent = 'Send a caravan'; cara.append(ch);
    const note = document.createElement('p'); note.className = 'ioNote'; note.textContent = 'Choose the cargo, how much, and where it goes. Caravans travel by road and can be intercepted by armies at war with your crown.'; cara.append(note);
    goodsSelect.setAttribute('aria-label', 'Caravan cargo');
    const dest = [...section.querySelectorAll(':scope > select')].find(x => x !== goodsSelect), go = [...section.querySelectorAll(':scope > button')].find(b => b.textContent.trim() === 'Dispatch caravan');
    if (dest) dest.setAttribute('aria-label', 'Caravan destination');
    box.after(cara); cara.append(goodsSelect, qtyLabel, ...(dest ? [dest] : []), ...(go ? [go] : []));
  }
  paint();
}

export const MARKET_STYLES = `.ioMarket .ioLots{display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin:6px 0}
.ioMarket .ioLots button{min-width:44px;margin:0}.ioMarket .ioLots button.on{background:#6b5532;border-color:#e6c47a}
.ioGoods{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:10px}
.ioGood{margin:0!important;padding:10px!important}.ioGood h3{margin:0 0 4px;font-size:17px;display:flex;gap:6px;align-items:center}
.ioGoodGlyph{font-size:20px}.ioGoodFacts{margin:0 0 6px;font-size:13px;color:#d2bd97}
.ioGoodActs{display:flex;gap:6px;flex-wrap:wrap}.ioGoodActs button{margin:0;flex:1 1 auto}
.ioGood .ioWhy{font-size:12.5px;margin:6px 0 0;color:#e7b9a6}`;
