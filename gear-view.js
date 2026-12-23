// Read-only view of a character's equipment for the game client's equipment interface (graphics-011).
// The catalogue, slots and rules stay in possessions.js; equipping still goes through POST /equip.
import {itemTypes, provenance} from './possessions.js';

const words = s => String(s).replace(/_/g, ' ').replace(/^./, c => c.toUpperCase());
export function gearView(a) {
  if (!a) return null;
  const equipped = new Set(Object.values(a.equipment ?? {}));
  const items = Object.values(a.items ?? {}).map(i => {
    const t = itemTypes[i.type] ?? {};
    const needs = t.profession && !a.professions?.[t.profession]?.active ? t.profession : null;
    return {id: i.id, type: i.type, label: words(i.type), slot: t.slot ?? null, skill: t.skill ?? t.profession ?? null, bonus: t.bonus ?? 0,
      durability: i.durability ?? null, equipped: equipped.has(i.id), provenance: provenance(i), usable: (i.durability ?? 1) > 0 && !needs && !!t.slot, needs};
  }).sort((x, y) => Number(y.equipped) - Number(x.equipped) || x.label.localeCompare(y.label));
  // Unmigrated legacy inventories are counted, not shown as items; equipping migrates them (possessions.js).
  const legacy = a.items ? 0 : Object.values(a.inventory ?? {}).reduce((n, v) => n + (Number(v) || 0), 0);
  return {slots: Object.fromEntries(Object.entries(a.equipment ?? {}).map(([slot, id]) => [slot, a.items?.[id] ? words(a.items[id].type) : null])), items, legacy};
}
