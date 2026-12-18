export const tracks=Object.freeze([{id:'gold-leaf',title:'Gold Leaf and Cedar',mood:'peace'},{id:'yamamah',title:'Iron Oath March — Yamamah Echo',mood:'war'},{id:'cruel-fate',title:'O Cruel Fate — Arabic',mood:'mourning'}]);
export function trackFor(mood){return tracks.find(t=>t.mood===mood)??tracks[0];}
export function trackFile(path){return tracks.find(t=>path===`/soundtrack/${t.id}.mp3`)?.id;}
