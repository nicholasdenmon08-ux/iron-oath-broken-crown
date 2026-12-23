import {accordsTick} from './accords.js';
import {lordshipTick} from './lordship.js';import {royalCouncilTick} from './royal-council.js';import {militaryCareerTick} from './military-career.js';import {escortTick} from './escort.js';
import {realmWarsTick} from './realm-wars.js';
import {retinueTick} from './retinue.js';
import {lodgingTick} from './lodging.js';
import {castleTick} from './castles.js';
import {knowledgeTick} from './knowledge.js';
import {authorizeDeath,marriageRefusal,absenceTick} from './absence.js';
import {libraryTick} from './library.js';
import {societyTick} from './society.js';
import {armyMovementTick} from './army-movement.js';
import {initializeRoadBrotherhood,roadBrotherhoodTick} from './road-brotherhood.js';
import {explorationTick} from './exploration.js';
import {fertilityServiceTick} from './fertility-services.js';
import {demographics,demographicTick,demographicCapacity,migrationTick,veteranRecoveryTick,reconcileMobilized} from './demography.js';
import {populationTick} from './population.js';
import {dailyHarvest,publicWorksTick} from './public-works.js';
import {lifeTick} from './alpha-life.js';
import {integrationTick,transferGold} from './integration.js';
import {scanNarrativeTriggers,syncNarrativeOutcomes} from './living-narrative.js';
import {institutionTick} from './institutions.js';
import {ecologyTick,landscapeTick} from './ecology.js';
import {productionTick,autonomousProduction,mineralDiscoveryTick} from './production-chain.js';
import {livelihoodTick} from './livelihood.js';
import {governanceTick} from './governance.js';
import {holdingReportTick} from './visibility.js';
import {provisionsTick} from './provisions.js';
import {fiscalTick} from './fiscal.js';
import {exileRecruitmentAllowed} from './succession.js';
import {rebellionTick} from './rebellion.js';
import {hospitalityTick} from './hospitality.js';
import {chronicleTick} from './chronicles.js';
import {regionalWeather,applyWeatherMagic,normalizeWorldWeather} from './weather.js';
import {propertyProductionTick} from './property-production.js';
import {hierarchyTick} from './hierarchy.js';
import {diplomacyTick} from './diplomacy.js';
import {depthTick} from './world-depth.js';
import {completeTick} from './living-complete.js';
import {bloodlineTick} from './bloodlines.js';
import {houseLegacyTick} from "./house-legacy.js";
import {greatHouseTick} from './great-houses.js';
import {obligationTick} from './obligations.js';
import {allianceTick} from "./alliances.js";
import {livingTick} from "./living.js";
import {networkTick} from './intelligence.js';
import {higherTick} from './higher-sacred.js';
import {enterpriseTick,autonomousTrade,planMerchantRoutes,investmentTick,commerceTick as businessTick} from './enterprise.js';
import {householdTick} from './household.js';
import {rowanTick,rowanDailyLife} from './rowan.js';
import {fleetTick} from './maritime.js';
import {sacredTick} from './sacred.js';
import {navalTick} from './naval.js';
import {economicTick,marketPrice,marketQuote} from './economy.js';
import {successionTick} from './succession.js';
import {dynasticTick} from './dynastic.js';
import {advancementTick} from './advancement.js';import {executorFor} from './wills.js';import {reconcileApprenticeships} from './apprenticeship.js';
import {careerTick} from './professions.js';
import {serviceTick} from './service.js';
import {estateWorldTick} from './estates.js';
import {warPlusTick} from './warplus.js';import {tacticalTick} from './tactical/encounter.js';
import {courtTick} from './intrigue.js';
import {campaignTick} from './campaigns.js';
import {logisticsTick} from './logistics.js';
import {initializeCivilization,civilizationTick} from './civilization.js';
import {intentionTick} from './intentions.js';
import {initializeReligion,religionTick} from './religion.js';
import {initializeGeography,geographyTick} from './geography.js';
import {initializePatronage,patronageTick} from './patronage.js';
import {politicalTick} from './politics.js';
import {initializeFealty,fealtyTick} from './fealty.js';
import {inheritanceAmbitionTick,lifeAimTick} from './ambition.js';
import {grantTick} from './grants.js';
import {initializeHouses,courtshipTick} from './courtship.js';
import {initializeMcCray,mccrayTick} from './mccray.js';
import {initializeWestmark,westmarkTick} from './westmark.js';
import {initializeHumphreys,humphreysTick} from './humphreys.js';
import {inheritItems} from './possessions.js';
import {recoveryTick} from './life.js';
import {expandedYouth,youthOffers} from './youth.js';
import {upbringingTick} from './upbringing.js';
import {legacyTick,childhoodCatalog} from './legacy.js';
import {seedPopulation,contextualOffers} from './scale.js';
import {layerTick,recordSuccession} from './layers.js';
import {familyTick,rowanCouncil} from './autonomy.js';
import {strategyTick} from './strategy.js';
import {newWorld,addActor,advance,issue,npcDecisions,decide} from './engine.js';
import {catalog} from './catalog.js';
import {authorities} from './expansion.js';
import {ancestralOffer} from './ancestry.js';
import {generateRegionalMissions} from './generation.js';
import {draw} from './variation.js';
import {wagePlan,budgetTick,royalHouseholdTick} from './public-finance.js';
import {governanceUnrestRelief} from './knowledge-influence.js';
catalog.push(...childhoodCatalog,...expandedYouth);
const check=(x,m)=>{if(!x)throw Error(m)};
const clamp=(x)=>Math.max(0,Math.min(100,x));
const qty=x=>Number.isSafeInteger(x)&&x>0;
export const units={levy:[10,8,1],spear:[22,30,2],sword:[35,25,3],archer:[30,10,3],crossbow:[45,15,4],lightCavalry:[40,20,5],heavyCavalry:[65,55,8],guard:[75,70,10],engineer:[15,20,6],mercenary:[45,35,9]};
export function seedWorld(total=600){const w=newWorld();w.accounts={};w.messages=[];w.reports=[];w.orders={};w.version=1;for(let k=0;k<6;k++){const realm=['Yamamah','Ashford','Northreach','Valewood','Dunmere','Westmark'][k];const id=`region-${k}`;w.regions[id]={id,realm,name:realm,unrest:35,loyalty:65,foodSupply:5000,foodDemand:1000,infrastructure:60,enemyStrength:0,banditStrength:25,population:10000,treasury:5000,owner:`crown-${k}`,tax:5,market:{food:1000,wood:500,iron:200}};addActor(w,{id:`crown-${k}`,name:`Crown of ${realm}`,kind:'authority',realm,regionId:id,gold:10000,food:1000,soldiers:0});for(let j=0;j<(k===5?86:100);j++)addActor(w,{id:`npc-${k}-${j}`,name:`${realm} inhabitant ${j+1}`,kind:'npc',realm,regionId:id,gold:200,food:100,soldiers:0,age:20+j%45,ambition:['wealth','family','security','influence','knowledge','military_glory'][j%6],parentIds:[],army:{},skills:{},inventory:{},rank:j%4});}for(const [authority,a] of Object.entries(authorities))addActor(w,{id:authority,name:a.name,authority,kind:'authority',realm:'Yamamah',regionId:'region-0',gold:authority==='rowan'?5000:0,food:100,soldiers:0});initializeHumphreys(w);initializeWestmark(w);initializeMcCray(w);initializeHouses(w);initializeFealty(w);initializePatronage(w);initializeGeography(w);initializeCivilization(w);initializeReligion(w);initializeRoadBrotherhood(w);return seedPopulation(w,total);}
export function recruit(w,id,type,count){const a=w.actors[id],r=w.regions[a?.regionId],u=units[type];check(a?.alive&&a.age>=18&&r&&u&&qty(count)&&exileRecruitmentAllowed(w,id),'recruitment unavailable in exile');const cost=count*u[2]*5;check(a.gold>=cost&&demographicCapacity(r).recruitable>=count,'cannot recruit');a.gold-=cost;r.treasury+=cost;r.mobilizedPopulation=(r.mobilizedPopulation??0)+count;a.recruitOrigins??={};a.recruitOrigins[r.id]=(a.recruitOrigins[r.id]??0)+count;a.army??={};a.army[type]=(a.army[type]??0)+count;a.soldiers+=count;}
export function trade(w,id,good,count,buy){const a=w.actors[id],r=w.regions[a?.regionId];check(a?.alive&&r&&Object.hasOwn(r.market,good)&&qty(count),'invalid trade');a.inventory??={};check(buy?r.market[good]>=count:(a.inventory[good]??0)>=count,'trade unavailable');const cost=marketQuote(r,good,count,buy),price=Math.round(cost/count);check(buy?a.gold>=cost:r.treasury>=cost,'trade unavailable');if(cost>0)transferGold(w,buy?'actor:'+id:'region:'+r.id,buy?'region:'+r.id:'actor:'+id,cost,'market:'+good);r.market[good]+=buy?-count:count;a.inventory[good]=(a.inventory[good]??0)+(buy?count:-count);return price;}
export function taxPolicy(w,id,region,rate){const r=w.regions[region];check(r?.owner===id&&Number.isInteger(rate)&&rate>=0&&rate<=20,'invalid tax');r.tax=rate;}
export function train(w,id,skill){const a=w.actors[id];check(a?.alive&&['leadership','diplomacy','commerce','stewardship','insight','learning'].includes(skill)&&a.gold>=5,'cannot train');a.gold-=5;w.regions[a.regionId].treasury+=5;a[skill]=clamp((a[skill]??50)+1);}
export function marry(w,x,y){const a=w.actors[x],b=w.actors[y];check(a?.alive&&b?.alive&&x!==y&&a.age>=18&&b.age>=18&&!a.spouse&&!b.spouse&&a.realm===b.realm,'invalid marriage');check(!marriageRefusal(w,x,y),'an absent player cannot be married');const ancestors=id=>{const s=new Set(),q=[id];while(q.length){const p=q.pop();if(s.has(p))continue;s.add(p);q.push(...(w.actors[p]?.parentIds??[]));}return s;};const aa=ancestors(x),bb=ancestors(y);check(![...aa].some(p=>bb.has(p)),'related characters');a.spouse=y;b.spouse=x;}
export function birth(w,x,y,id){const a=w.actors[x],b=w.actors[y];check(a?.alive&&b?.alive&&a.spouse===y&&b.spouse===x&&a.age>=18&&b.age>=18&&!w.actors[id],'invalid birth');addActor(w,{id,name:`Child of ${a.name}`,kind:'npc',realm:a.realm,regionId:a.regionId,gold:0,food:0,soldiers:0,age:0,born:w.day,parentIds:[x,y],ambition:a.ambition,skill:Math.round((a.skill+b.skill)/2),army:{},inventory:{}});return w.actors[id];}
export function death(w,id,cause){const a=w.actors[id];check(a?.alive&&['npc','player'].includes(a.kind),'invalid death');const tag=authorizeDeath(w,id,cause);a.alive=false;a.deathRecord=tag;a.finalWish??='Remember our family';if(a.spouse&&w.actors[a.spouse])w.actors[a.spouse].spouse=null;const ex=executorFor(w,a),heir=ex.heir;if(heir){if(ex.spouse&&a.gold>0){const share=Math.floor(a.gold*ex.spouseShare);ex.spouse.gold=(ex.spouse.gold??0)+share;a.gold-=share;a.bequeathed={spouse:ex.spouse.id,gold:share};}inheritItems(a,heir);heir.gold+=a.gold;a.gold=0;if(ex.viaWill)a.willHonoured={heir:heir.id,day:w.day};if(!ex.spouseHeir)for(const r of Object.values(w.regions))if(r.owner===id)recordSuccession(w,r.id,id,heir.id);}else if(a.kind==='npc'&&!a.accountId&&a.gold>0&&w.regions[a.regionId]){a.escheated=a.gold;transferGold(w,'actor:'+id,'region:'+a.regionId,a.gold,'escheat: no heir');}return heir?.id??null;}
export function branch(w,id,actor,choice){const m=w.missions[id];check(m?.status==='active'&&m.assignment.actorId===actor&&m.assignment.branch?.pending&&['press','caution','aid'].includes(choice),'invalid branch');const a=w.actors[actor];if(choice==='aid'){check(a.food>=5,'need food');a.food-=5;}m.assignment.branch={pending:false,choice};m.assignment.context??={difficultyDelta:0,relationshipBonus:0,unrestAtAcceptance:w.regions[m.regionId].unrest};m.assignment.context.relationshipBonus+=choice==='press'?5:choice==='aid'?8:2;}
export function tick(w,secret,observe){const checkpoint=name=>{if(observe)observe(name,w);};normalizeWorldWeather(w);initializeRoadBrotherhood(w);checkpoint('start');tacticalTick(w,secret);checkpoint('tacticalTick(w,secret)');if(!w.chronicles?.initialized)chronicleTick(w);checkpoint('chronicleTick(w)');const next=w.day+1;if(next%3===0)rowanCouncil(w);for(const r of Object.values(w.regions)){r.weather=applyWeatherMagic(w,r,next,regionalWeather({day:next,regionId:r.id,climate:r.climate??(r.realm==='Yamamah'?'arid':'temperate')}));r.foodSupply=Math.max(0,r.foodSupply+dailyHarvest(w,r,r.weather.harvest)-r.foodDemand);r.unrest=clamp(r.unrest+(r.foodSupply<r.foodDemand?4:-1)+(r.tax>12?2:0));if(next%7===0)applyLawRelief(w,r);r.loyalty=100-r.unrest;generateRegionalMissions(w,r.id,r.owner);}budgetTick(w,next);royalHouseholdTick(w,next);const wageFor=wagePlan(w,next);for(const a of Object.values(w.actors)){if(!a.alive||!['npc','player'].includes(a.kind))continue;const r=w.regions[a.regionId];const wage=Math.min(r.treasury,wageFor(a));if(wage>0)transferGold(w,'region:'+r.id,'actor:'+a.id,wage,'daily wage');if(wage>0&&r.budget)r.budget.wages+=wage;const tax=Math.min(a.gold,Math.floor(a.gold*r.tax/1000));if(tax>0)transferGold(w,'actor:'+a.id,'region:'+r.id,tax,'daily tax');const upkeep=Math.min(a.gold,a.soldiers);if(upkeep>0){demographics(r).purse??=0;transferGold(w,'actor:'+a.id,'commons:'+r.id,upkeep,'army upkeep');}if(next%365===0){a.age=(a.age??18)+1;if(a.age>75&&draw(secret,a.id,next,'death')<.15)death(w,a.id,{kind:'natural',cause:'old age'});}if(a.alive&&a.age>=18&&draw(secret,a.id,next,'ghost')<.02){const offer=ancestralOffer(w,a.id,secret);if(offer)issue(w,offer);}}for(const [authority,profile] of Object.entries(authorities)){if(next% (authority==='rowan'?3:7)!==0)continue;const occupied=new Set(Object.values(w.missions).filter(m=>m.issuerId===authority&&['available','active'].includes(m.status)).map(m=>m.targetId));const pool=Object.values(w.actors).filter(a=>a.alive&&a.regionId&&['player','npc'].includes(a.kind)&&!occupied.has(a.id));if(!pool.length)continue;const preferred=authority==='rowan'?pool.filter(a=>a.regionId===w.actors.rowan.agenda?.region):[];const candidates=preferred.length?preferred:pool;const a=candidates[Math.floor(draw(secret,authority,next)*candidates.length)];let templates=catalog.filter(t=>t.authority===authority);if(authority==='rowan'){const goal=w.actors.rowan.agenda.goal;const match=templates.filter(t=> (goal==='restore order'?/feud|truce|oath|accusation/:goal==='secure provisions'?/grain/:/council|envoy|truce/).test(t.objective));if(match.length)templates=match;}const t=templates[Math.floor(draw(secret,authority,next,'template')*templates.length)];if(w.actors[authority].gold>=t.reward.gold)issue(w,{id:`${authority}:${next}`,templateId:t.id,issuerId:authority,targetId:a.id,regionId:a.regionId});}checkpoint('regional and authority actions');contextualOffers(w,secret);checkpoint('contextualOffers(w,secret)');youthOffers(w,secret);checkpoint('youthOffers(w,secret)');npcDecisions(w,secret);checkpoint('npcDecisions(w,secret)');for(const m of Object.values(w.missions))if(m.status==='active'&&m.assignment.due>next&&!m.assignment.branch)m.assignment.branch={pending:true,event:m.assignment.context?.event??'unexpected news'};advance(w,next,secret);checkpoint('advance');strategyTick(w);checkpoint('strategyTick(w)');explorationTick(w,secret);checkpoint('explorationTick');retinueTick(w,secret);checkpoint('retinueTick');castleTick(w);checkpoint('castleTick');lodgingTick(w,secret);checkpoint('lodgingTick');armyMovementTick(w);checkpoint('armyMovementTick');roadBrotherhoodTick(w,secret);checkpoint('roadBrotherhoodTick');navalTick(w);checkpoint('navalTick(w)');fleetTick(w,secret);checkpoint('fleetTick(w,secret)');rowanTick(w);checkpoint('rowanTick(w)');rowanDailyLife(w);checkpoint('rowanDailyLife');layerTick(w);checkpoint('layerTick(w)');familyTick(w,secret);checkpoint('familyTick(w,secret)');legacyTick(w,secret);checkpoint('legacyTick(w,secret)');upbringingTick(w,secret);checkpoint('upbringingTick(w,secret)');recoveryTick(w);checkpoint('recoveryTick(w)');humphreysTick(w);checkpoint('humphreysTick(w)');westmarkTick(w);checkpoint('westmarkTick(w)');mccrayTick(w);checkpoint('mccrayTick(w)');courtshipTick(w,secret);checkpoint('courtshipTick(w,secret)');grantTick(w,secret);checkpoint('grantTick(w,secret)');fealtyTick(w);checkpoint('fealtyTick(w)');rebellionTick(w);checkpoint('rebellionTick(w)');inheritanceAmbitionTick(w);checkpoint('inheritanceAmbitionTick(w)');lifeAimTick(w);checkpoint('lifeAimTick(w)');politicalTick(w);checkpoint('politicalTick(w)');patronageTick(w);checkpoint('patronageTick(w)');geographyTick(w);checkpoint('geographyTick(w)');civilizationTick(w,secret);checkpoint('civilizationTick(w,secret)');logisticsTick(w);checkpoint('logisticsTick(w)');campaignTick(w,secret);checkpoint('campaignTick(w,secret)');courtTick(w,secret);checkpoint('courtTick(w,secret)');estateWorldTick(w);checkpoint('estateWorldTick(w)');warPlusTick(w);checkpoint('warPlusTick(w)');realmWarsTick(w,secret);checkpoint('realmWarsTick(w)');accordsTick(w);checkpoint('accordsTick');lordshipTick(w,secret);checkpoint('lordshipTick');royalCouncilTick(w);checkpoint('royalCouncilTick');militaryCareerTick(w);checkpoint('militaryCareerTick');escortTick(w);checkpoint('escortTick');religionTick(w);checkpoint('religionTick(w)');serviceTick(w);checkpoint('serviceTick(w)');sacredTick(w);checkpoint('sacredTick(w)');higherTick(w,secret);checkpoint('higherTick(w,secret)');hierarchyTick(w);checkpoint('hierarchyTick(w)');networkTick(w,secret);checkpoint('networkTick(w,secret)');intentionTick(w,secret);checkpoint('intentionTick(w,secret)');careerTick(w,secret,issue);checkpoint('careerTick(w,secret,issue)');reconcileApprenticeships(w);checkpoint('reconcileApprenticeships(w)');advancementTick(w);checkpoint('advancementTick(w)');institutionTick(w);checkpoint('institutionTick(w)');knowledgeTick(w,secret);checkpoint('knowledgeTick(w,secret)');libraryTick(w,secret);checkpoint('libraryTick(w,secret)');dynasticTick(w);checkpoint('dynasticTick(w)');successionTick(w);checkpoint('successionTick(w)');absenceTick(w);checkpoint('absenceTick(w)');ecologyTick(w);checkpoint('ecologyTick(w)');landscapeTick(w);checkpoint('landscapeTick(w)');mineralDiscoveryTick(w);checkpoint('mineralDiscoveryTick(w)');economicTick(w);checkpoint('economicTick(w)');livelihoodTick(w);checkpoint('livelihoodTick(w)');societyTick(w,secret);checkpoint('societyTick(w,secret)');productionTick(w);checkpoint('productionTick(w)');autonomousProduction(w);checkpoint('autonomousProduction(w)');householdTick(w,secret);checkpoint('householdTick(w,secret)');livingTick(w,secret);checkpoint('livingTick(w,secret)');allianceTick(w,secret);checkpoint('allianceTick(w,secret)');obligationTick(w,secret);checkpoint('obligationTick(w,secret)');depthTick(w,secret);checkpoint('depthTick(w,secret)');greatHouseTick(w);checkpoint('greatHouseTick(w)');houseLegacyTick(w);checkpoint('houseLegacyTick(w)');propertyProductionTick(w);checkpoint('propertyProductionTick(w)');bloodlineTick(w);checkpoint('bloodlineTick(w)');completeTick(w,secret);checkpoint('completeTick(w,secret)');diplomacyTick(w);checkpoint('diplomacyTick(w)');enterpriseTick(w);checkpoint('enterpriseTick(w)');autonomousTrade(w);checkpoint('autonomousTrade(w)');planMerchantRoutes(w);checkpoint('planMerchantRoutes(w)');businessTick(w,secret);checkpoint('businessTick(w,secret)');investmentTick(w);checkpoint('investmentTick(w)');hospitalityTick(w);checkpoint('hospitalityTick(w)');fiscalTick(w);checkpoint('fiscalTick(w)');provisionsTick(w);reconcileMobilized(w);demographicTick(w);migrationTick(w);populationTick(w);publicWorksTick(w);veteranRecoveryTick(w);fertilityServiceTick(w);checkpoint('provisionsTick(w)');governanceTick(w);checkpoint('governanceTick(w)');holdingReportTick(w);checkpoint('holdingReportTick(w)');chronicleTick(w);checkpoint('chronicleTick(w)');integrationTick(w);checkpoint('integrationTick(w)');syncNarrativeOutcomes(w);scanNarrativeTriggers(w);checkpoint('livingNarrative');lifeTick(w);checkpoint('lifeTick(w)');w.reports.push({day:next,text:`The chronicles record another day across the six realms.`});return w;}
// The library's governance influence: a ruler's (or the region's) law knowledge adds at most 0.5 unrest relief a week.
// Fractions are carried on the region, so the cap holds over any number of weeks (at most 1 point per fortnight).
export function applyLawRelief(w,r){if(!(r.unrest>0))return 0;r.lawRelief=(r.lawRelief??0)+governanceUnrestRelief(w,r.owner,r.id);const n=Math.floor(r.lawRelief);if(n>0){r.unrest=clamp(r.unrest-n);r.lawRelief-=n;}return n;}
