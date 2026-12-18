// Owner-confirmed canon; screenplay audit remains incomplete.
export const canonicalCharacters=Object.freeze([
 Object.freeze({key:'elswyth',name:'Elswyth',father:'delmont',maternalReputation:'Daughter of a sight-seer whom some call a witch.',source:'Owner direction 2026-12-18'}),
 Object.freeze({key:'lyanne',name:'Lyanne',father:'delmont',maternalReputation:'Daughter of a sight-seer whom some call a witch.',source:'Owner direction 2026-12-18'}),
 Object.freeze({key:'groa',name:'Groa',source:'Owner direction 2026-12-18'})
]);
export function canonCharacter(key){return canonicalCharacters.find(c=>c.key===key)??null;}
