// How knowledge bears on the world: small, contextual, capped modifiers read from w.knowledge (no imports, so any
// system may use it without import cycles). Every modifier takes the single best relevant source (max, never a
// sum), so owning more manuscripts, more copies or more readers cannot stack into a runaway bonus.
//
//  domain       source                                               effect (cap)
//  profession   the worker's recorded scholarly level in the          +xp per professional work, xp x K/1000 (remainder carried)
//               profession's fields (only exists once they have        (cap +10%)
//               studied or been taught; untaught workers get nothing)
//  agriculture  the region's surviving agriculture works (best        food production x (1 + level/2500) (cap +4%)
//               quality x fidelity of a non-secret copy in the region)
//  governance   the ruler's law, or half the region's law level        extra unrest relief per week (cap 0.5)
//  diplomacy    the envoy's best of law and languages                  + acceptance points (cap 5)
//  military     the commander's military science                       + morale points (cap 3)
export const INFLUENCE_CAPS=Object.freeze({profession:.1,agriculture:.04,governance:.5,diplomacy:5,military:3});
// Mirrors knowledge.js PROFESSION_FIELDS (asserted equal by tests/library.test.js).
export const INFLUENCE_FIELDS=Object.freeze({scholar:['history','law','natural-philosophy','letters','languages','astronomy'],clergy:['theology','letters','history'],physician:['medicine','herbalism'],farmer:['agriculture'],artisan:['engineering'],miner:['engineering'],merchant:['commerce','letters'],sailor:['navigation'],explorer:['geography','navigation'],soldier:['military-science'],swordsman:['military-science'],diplomat:['law','languages','letters'],household:['letters','history'],spy:['languages'],seer:['astronomy','arcana'],sorcerer:['arcana','letters'],witch:['herbalism','arcana']});
const num=x=>Number.isFinite(x)?Math.max(0,Math.min(100,x)):0;
const learned=(w,id,field)=>num(w?.knowledge?.learning?.[id]?.fields?.[field]);
const regional=(w,region,field)=>num(w?.knowledge?.regionLevels?.[region]?.[field]);

// Fraction of extra experience per professional work (professions.js carries the remainder between days, so
// small awards of 1-4 xp still benefit without rounding to nothing or rounding up).
export function professionXpRate(w,actorId,profession){
  const k=Math.max(0,...(INFLUENCE_FIELDS[profession]??[]).map(f=>learned(w,actorId,f)));
  return Math.min(INFLUENCE_CAPS.profession,k/1000);
}
export function agricultureYieldMultiplier(w,region){return 1+Math.min(INFLUENCE_CAPS.agriculture,regional(w,region,'agriculture')/2500);}
export function governanceUnrestRelief(w,rulerId,region){return Math.min(INFLUENCE_CAPS.governance,Math.max(learned(w,rulerId,'law'),regional(w,region,'law')/2)/200);}
export function diplomacyBonus(w,envoyId){return Math.min(INFLUENCE_CAPS.diplomacy,Math.max(learned(w,envoyId,'law'),learned(w,envoyId,'languages'))/20);}
export function commandMoraleBonus(w,commanderId){return Math.min(INFLUENCE_CAPS.military,learned(w,commanderId,'military-science')/33);}
// A read-only summary for the viewer's own panel.
export function influenceSummary(w,actorId,region){
  return {agriculture:Math.round((agricultureYieldMultiplier(w,region)-1)*1000)/10,governance:Math.round(governanceUnrestRelief(w,actorId,region)*100)/100,
    diplomacy:Math.round(diplomacyBonus(w,actorId)*10)/10,military:Math.round(commandMoraleBonus(w,actorId)*10)/10,caps:INFLUENCE_CAPS};
}
