// How a house is written. House ids are lower case with doubled letters folded (mccray -> mcray), so the spelling has to be put back here.
const SPELT = Object.freeze({mcray: 'McCray', mccray: 'McCray', valewod: 'Valewood', halvarson: 'Halvarsson'});
export function houseName(id) {
  const s = String(id ?? '').trim().replace(/^House /, ''); if (!s) return null;
  return Object.hasOwn(SPELT, s.toLowerCase()) ? SPELT[s.toLowerCase()] : s.charAt(0).toUpperCase() + s.slice(1);
}
export const houseTitle = id => { const n = houseName(id); return n ? 'House ' + n : null; };
