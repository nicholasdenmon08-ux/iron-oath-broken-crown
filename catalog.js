import {professionCatalog} from './profession-catalog.js';
import {religiousCatalog,faithCatalog} from './religious-catalog.js';
import {ancestralCatalog} from './ancestry.js';
import {authorityCatalog,generalExpansion} from "./expansion.js";
// Each template defines a world trigger, available approaches, and costs.
const groups = {
 military:['Suppress rebellion','Defend fortress','Escort caravan','Reinforce army','Patrol border','Lift a siege','Train the militia','Recover a captured banner','Secure a mountain pass'],
 diplomacy:['Negotiate peace','Arrange alliance','Secure treaty','Mediate feud','Exchange prisoners','Host a summit','Negotiate safe passage','Settle a border claim','Renew a vassal oath'],
 commerce:['Open trade route','Fulfill contract','Establish market','Acquire supplies','Finance expedition','Supply a shipyard','Recover a debt','Broker a wool shipment','Establish a guild'],
 espionage:['Investigate betrayal','Uncover conspiracy','Gather intelligence','Identify corrupt official','Expose a forged decree','Locate a missing envoy','Verify a rumor','Identify a double agent'],
 governance:['Resolve unrest','Collect taxes','Appoint steward','Reform laws','Investigate corruption','Conduct a census','Audit a granary','Resolve a guild strike','Organize a royal visit'],
 exploration:['Survey wilderness','Discover ruins','Chart roads','Locate missing expedition','Map a river crossing','Survey mineral deposits','Locate a lost shrine','Explore an island'],
 religion:['Restore temple','Resolve religious dispute','Escort pilgrims','Sponsor festival','Protect a sanctuary','Recover a relic','Mediate a succession dispute','Organize charitable relief'],
 dynasty:['Educate heir','Arrange marriage','Settle inheritance','Reconcile relatives','Find a guardian','Recover family records','Negotiate a dowry','Host a family council'],
 justice:['Investigate theft','Resolve land dispute','Conduct trial','Recover stolen property','Hear a merchant appeal','Investigate arson','Resolve a water rights dispute','Review a wrongful sentence'],
 construction:['Repair fortress','Build bridge','Improve roads','Expand farms','Establish settlement','Dig an irrigation canal','Build a granary','Restore a harbor'],
 personal:['Repay favor','Rescue companion','Fulfill oath','Reconcile rival','Seek mentorship','Deliver a sealed letter','Find a missing relative','Honor a fallen companion'],
 survival:['Stockpile grain','Prepare for winter','Respond to plague','Assist refugees','Relieve famine','Secure clean water','Evacuate a flooded village','Restore a failed harvest']
};
const approaches={military:['negotiate','defend','assault','relief'],diplomacy:['negotiate','mediate'],commerce:['trade','invest'],espionage:['investigate','observe'],governance:['negotiate','reform'],exploration:['survey','escort'],religion:['mediate','fund'],dynasty:['negotiate','mentor'],justice:['investigate','mediate'],construction:['fund','organize'],personal:['negotiate','assist'],survival:['relief','organize']};
export const baseCatalog=Object.entries(groups).flatMap(([category,names])=>names.map((title,i)=>({id:`${category}-${i+1}`,title,category,approaches:approaches[category],difficulty:Math.min(95,45+i*8),duration:2+i%3,reward:{gold:100+i*50,renown:10+i*3,influence:5+i,experience:20+i*5},cost:{gold:20+i*10,food:10+i*5,soldiers:category==='military'?40+i*15:0}})));

export const catalog=[...baseCatalog,...generalExpansion,...authorityCatalog,...ancestralCatalog,...religiousCatalog,...faithCatalog,...professionCatalog];
