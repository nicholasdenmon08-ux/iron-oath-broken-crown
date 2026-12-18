export const paths={
swordsman:['Training','Dueling','Championship','School of arms','Living legend'],
soldier:['Drill','Veteran service','Command eligibility','Campaign distinction','Military legacy'],
assassin:['Underworld introduction','Fictional contracts','Patron intrigue','Notoriety','Shadow legend'],
witch:['Herbal lore','Healing rituals','Weather rites','Countermagic','Coven legacy'],
sorcerer:['Runic study','Wards','Weather rites','Greater enchantment','Arcane legacy'],
seer:['Omens','Interpretation','Counsel','Prophecy','Oracle legacy'],
merchant:['Local trade','Caravans','Regional contracts','Trade network','Commercial legacy'],
farmer:['Cultivation','Crop rotation','Irrigation','Regional provisioning','Agricultural legacy'],
artisan:['Basic craft','Specialization','Fine craftsmanship','Masterworks','Craft legacy'],
physician:['Care','Diagnosis','Treatment','Institutional healing','Medical legacy'],
scholar:['Study','Teaching','Research','Authorship','Intellectual legacy'],
clergy:['Study','Community service','Sanctuary','Institutional leadership','Spiritual legacy'],
explorer:['Travel','Survey','Expedition','Discovery','Exploration legacy'],
diplomat:['Messages','Negotiation','Mediation','Treaties','Peace legacy'],
spy:['Reports','Verification','Networks','Counterintelligence','Intelligence legacy'],
sailor:['Seamanship','Navigation','Command','Fleet leadership','Maritime legacy'],
household:['Service','Stewardship','Administration','Trusted counsel','Service legacy'],
criminal:['Underworld contacts','Illicit commerce','Faction relations','Underworld influence','Infamous legacy']
};
export function progressionView(a){return Object.fromEntries(Object.entries(a.professions??{}).filter(([p])=>paths[p]).map(([p,c])=>{const mastery=Math.max(0,Math.min(100,Math.floor((c.xp??0)/2))),tier=Math.min(4,Math.floor(mastery/20));return [p,{mastery,tier,milestone:paths[p][tier],next:paths[p][tier+1]??null,active:c.active===true}];}));}
export function ritualOutcome(roll,mastery){const m=Math.max(0,Math.min(100,mastery));const exceptional=.05+m*.0015,success=.2+m*.004,partial=.2,backfire=.2-m*.0015;if(roll<exceptional)return 'exceptional';if(roll<exceptional+success)return 'success';if(roll<exceptional+success+partial)return 'partial';if(roll>=1-backfire)return 'backfire';return 'failure';}
