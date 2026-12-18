export const tracks=Object.freeze([{id:'gold-leaf',title:'Gold Leaf and Cedar',mood:'peace'},{id:'yamamah',title:'Iron Oath March — Yamamah Echo',mood:'war'},{id:'cruel-fate',title:'O Cruel Fate — Arabic',mood:'mourning'}]);
export function trackFor(mood){return tracks.find(t=>t.mood===mood)??tracks[0];}
export function trackFile(path,available=[]){return [...tracks,...registeredArrangements(available)].find(t=>path===`/soundtrack/${t.id}.mp3`)?.id;}

 // Planned assets are not playable until explicitly registered as available.
export const houseThemes=Object.freeze({delmont:'iron-oath',elswyth:'where-my-heart-remains',lyanne:'unbroken-flame',mccray:'highland-oath',stevenson:'blood-of-the-ancestors',humphreys:'dragon-of-the-valley',halvar:'sons-of-the-north',peregrine:'beyond-the-horizon'});
export const arrangements=Object.freeze(['anthem','peace','war','love','mourning','glory']);
export function adaptiveTrack({house,mood='peace',available=[]}={}){
 const theme=Object.hasOwn(houseThemes,house)?houseThemes[house]:undefined;
 const arrangement=arrangements.includes(mood)?mood:'peace';
 const ready=new Set(available);
 if(theme){const id=theme+'-'+arrangement;if(ready.has(id))return {id,mood:arrangement,house};}
 return trackFor(arrangement);
}

export function registeredArrangements(available=[]){
 const ready=new Set(available);
 return [...ceremonialTracks,...Object.entries(houseThemes).flatMap(([house,theme])=>arrangements.map(mood=>({id:theme+'-'+mood,title:theme.replaceAll('-',' ')+' — '+mood,house,mood})))].filter(t=>ready.has(t.id));
}

export const ceremonialTracks=Object.freeze([{id:'the-cradle-of-tomorrow',title:'The Cradle of Tomorrow',mood:'birth'},{id:'two-houses-one-hearth',title:'Two Houses, One Hearth',mood:'marriage'},{id:'when-the-hearth-grows-cold',title:'When the Hearth Grows Cold',mood:'death'},{id:'the-weight-of-a-name',title:'The Weight of a Name',mood:'coming-of-age'}]);
export function ceremonyTrack(event,available=[]){return ceremonialTracks.find(t=>t.mood===event&&available.includes(t.id))??null;}
