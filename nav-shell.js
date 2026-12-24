// Iron Oath navigation shell: one route registry and one navigation state shared by desktop and mobile.
// Every gameplay page (a <section data-page> built by mobile.html) is assigned to one of five destinations.
// The shell owns: the top status bar, the account menu, the desktop rail, the mobile bottom bar and section
// sheet, hash routes (#/military/armies), Back/Close, and per-page scroll memory. It never performs gameplay
// actions itself: every action still goes through the existing controls and the server's authorization.

export const DESTINATIONS = [
  {id: 'world', label: 'World', hint: 'Atlas, settlements, travel and local places'},
  {id: 'character', label: 'Character', hint: 'Profile, family, relationships, gear, skills and faith'},
  {id: 'domain', label: 'Domain', hint: 'Estates, economy, government, diplomacy and influence'},
  {id: 'military', label: 'Military', hint: 'Armies, officers, campaigns and fleets'},
  {id: 'journal', label: 'Journal', hint: 'Decisions, missions, letters and chronicles'},
];

// [page name in mobile.html, destination, group, label shown to players, search keywords]
const TABLE = [
  ['Map', 'world', 'Atlas & travel', 'Strategic atlas', 'map journey travel roads kingdoms armies caravans'],
  ['Daily life', 'world', 'Settlements', 'Current settlement', 'town city village explore streets buildings tavern'],
  ['Market', 'world', 'Local establishments', 'Market', 'buy sell trade goods prices craft production shop merchant'],
  ['People of the realm', 'world', 'Local establishments', 'People of the realm', 'inhabitants contacts npc'],
  ['Conservation', 'world', 'Atlas & travel', 'Land & forests', 'ecology forest fertility'],
  ['Overview', 'character', 'Profile', 'Profile', 'summary guide next steps'],
  ['Life', 'character', 'Profile', 'Life & upbringing', 'activities rest study downtime'],
  ['Health & gear', 'character', 'Inventory & equipment', 'Armour, wardrobe & health', 'items equip heal physician gear armour armor weapons wardrobe heraldry crest smithy craft repair inventory'],
  ['Training', 'character', 'Skills & professions', 'Training', 'skill practice'],
  ['Professions', 'character', 'Skills & professions', 'Professions', 'career job work'],
  ['Work and companions', 'character', 'Skills & professions', 'Work & companions', 'employment hire wage companion adventurer'],
  ['Guilds & contracts', 'character', 'Skills & professions', 'Guilds & contracts', 'guild apprenticeship contract'],
  ['Service', 'character', 'Skills & professions', 'Service & followers', 'followers requests'],
  ['Family', 'character', 'Family & dynasty', 'Family & household', 'children descendant heir play as house'],
  ['Generational ambitions', 'character', 'Family & dynasty', 'Generational ambitions', 'legacy'],
  ['Dynastic marriage', 'character', 'Relationships', 'Courtship & marriage', 'marry partner romance trust'],
  ['Feasts and hospitality', 'character', 'Relationships', 'Feasts & hospitality', 'banquet guests'],
  ['Beliefs', 'character', 'Faith & development', 'Beliefs & rituals', 'religion faith ritual'],
  ['Faith & council', 'character', 'Faith & development', 'Faith & council', 'church council'],
  ['Sacred studies', 'character', 'Faith & development', 'Sacred studies', 'spells witch sorcerer alchemist'],
  ['Pacts and sacred journeys', 'character', 'Faith & development', 'Pacts & pilgrimages', 'pilgrimage pact sacred journey'],
  ['Estates', 'domain', 'Estates & properties', 'Estates', 'property land manor'],
  ['Estates and commerce', 'domain', 'Economy & enterprises', 'Estates & commerce', 'enterprise trade income'],
  ['Family settlements and workshops', 'domain', 'Economy & enterprises', 'Settlements & workshops', 'workshop found settlement'],
  ['House ambitions', 'domain', 'Institutions & influence', 'House ambitions', 'influence prestige'],
  ['Governance', 'domain', 'Government & council', 'Governance', 'tax policy rule decree'],
  ['Realm', 'domain', 'Government & council', 'Realm', 'kingdom crown sovereign'],
  ['Court', 'domain', 'Government & council', 'Court & offices', 'appoint officer office'],
  ['Succession and councils', 'domain', 'Government & council', 'Succession & councils', 'claim heir throne'],
  ['Household and works', 'domain', 'Government & council', 'Household & works', 'budget petition road bridge walls patrol steward'],
  ['War and peace', 'domain', 'Government & council', 'War & peace', 'declare treaty terms occupation truce reparations vassals'],
  ['Rebellions and loyalists', 'domain', 'Government & council', 'Rebellions & loyalists', 'revolt unrest'],
  ['Fealty', 'domain', 'Diplomacy', 'Fealty', 'lord vassal swear oath'],
  ['Feudal obligations', 'domain', 'Diplomacy', 'Feudal obligations', 'levy duty'],
  ['Intelligence and household', 'domain', 'Diplomacy', 'Intelligence & household', 'spy agents network'],
  ['Religious authority and relics', 'domain', 'Institutions & influence', 'Religious authority', 'relic church institution'],
  ['Military', 'military', 'Armies & formations', 'Armies', 'march recruit levy soldiers camp battle officer delegate'],
  ['Campaigns', 'military', 'Campaigns', 'Campaigns & sieges', 'war siege conquer'],
  ['Fleet and ports', 'military', 'Fleets', 'Fleets & ports', 'ships navy port'],
  ['Independent fleets', 'military', 'Fleets', 'Independent fleets', 'privateer'],
  ['Pending decisions', 'journal', 'Decisions', 'Pending decisions', 'offers requests answer'],
  ['Missions', 'journal', 'Missions', 'Missions', 'quest task'],
  ['Dispatches', 'journal', 'Correspondence', 'Dispatches & letters', 'notices reports news letters'],
  ['Chronicle', 'journal', 'Chronicles', 'Your chronicle', 'history events'],
  ['Family chronicles', 'journal', 'Chronicles', 'Family chronicles', 'house history'],
  ['Rowan chronicle', 'journal', 'Chronicles', 'Rowan’s chronicle', 'rowan peregrine'],
  ['Account', 'account', 'Account', 'Account settings', 'membership sign out'],
];
const slug = t => t.toLowerCase().replace(/’/g, '').replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
export const ROUTES = TABLE.map(([page, dest, group, label, keywords]) => ({id: dest + '/' + slug(label), page, dest, group, label, keywords}));
const byPage = new Map(ROUTES.map(r => [r.page, r])), byId = new Map(ROUTES.map(r => [r.id, r]));
export const routeForPage = page => byPage.get(page) ?? {id: 'character/' + slug(page), page, dest: 'character', group: 'Other', label: page, keywords: ''};
export const routeForHash = hash => byId.get(String(hash ?? '').replace(/^#\/?/, '')) ?? null;
export const parentOf = route => route.dest === 'account' ? null : DESTINATIONS.find(d => d.id === route.dest);

// Decisions waiting for the player, each linked to the page where it is answered (genuine state only).
export function pendingDecisions(s) {
  const n = x => (Array.isArray(x) ? x.length : 0), out = [];
  const add = (count, text, page) => { if (count > 0) out.push({count, text, page}); };
  add(n(s?.militaryCommand?.offers), 'command offers', 'Military');
  add(n(s?.court?.offers), 'court offers', 'Court');
  add(n(s?.advancement?.offers), 'guild or apprenticeship offers', 'Guilds & contracts');
  add(n(s?.network?.offers) + n(s?.network?.doubleOffers), 'intelligence offers', 'Intelligence and household');
  add(n(s?.service?.requests), 'requests from followers', 'Service');
  add(n(s?.politics?.requests), 'fealty requests', 'Fealty');
  add(n(s?.life?.fertilityOffers), 'family proposals', 'Family');
  return out;
}

export function statusLine(s) {
  const a = s?.actor ?? {}, army = s?.army ?? {};
  let duty = null;
  if (army.march) duty = 'Marching to ' + (army.march.destinationName ?? army.march.destination) + ' · arrives day ' + army.march.arrivalDay;
  else if (army.camp) duty = army.camp.commanderAway ? 'Army encamped at ' + army.camp.placeName + ' · you are away' : 'Army encamped at ' + army.camp.placeName;
  else if (s?.travel) duty = 'Travelling to ' + (s.travel.destinationName ?? s.travel.destination);
  else if (army.journey) duty = 'Travelling to ' + army.journey.destinationName + ' · arrives day ' + army.journey.arrivalDay; // #21: personal journeys too
  return {name: a.name, place: s?.region?.name ?? '', day: s?.day ?? 0, season: s?.weather?.season ?? '',
    gold: a.gold ?? 0, food: a.food ?? 0, soldiers: a.soldiers ?? 0, duty};
}

// ---------------------------------------------------------------------------------------------------
const ICONS = {
  world: '<path d="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 0c2.5 2.6 3.6 5.6 3.6 9s-1.1 6.4-3.6 9m0-18C9.5 5.6 8.4 8.6 8.4 12s1.1 6.4 3.6 9M3.6 9h16.8M3.6 15h16.8"/>',
  character: '<path d="M12 3c-3 0-5 2.2-5 5.2V11c0 1.2.4 2.3 1.2 3.1L12 17l3.8-2.9c.8-.8 1.2-1.9 1.2-3.1V8.2C17 5.2 15 3 12 3Zm-5 6h10M12 9v4M5 21c1.2-2.4 3.8-4 7-4s5.8 1.6 7 4"/>',
  domain: '<path d="M4 21V9l2-1.5L8 9v3h2V6l2-2 2 2v6h2V9l2-1.5L20 9v12M4 21h16M10 21v-4a2 2 0 0 1 4 0v4"/>',
  military: '<path d="M5 4l9 9M4 3h3l9.5 9.5-3 3L4 6V3Zm15 0h-3l-4.5 4.5M17.5 13.5l3 3-2 2-3-3M6.5 16.5l-3 3 2 2 3-3M9 15l-2.5-2.5"/>',
  journal: '<path d="M6 3h11a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6V3Zm0 0a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2M9 8h7M9 12h7M9 16h4"/>',
  back: '<path d="M15 5l-7 7 7 7"/>', close: '<path d="M6 6l12 12M18 6L6 18"/>', search: '<path d="M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14Zm9 16-4-4"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>', resume: '<path d="M9 6l6 6-6 6"/>',
  bell: '<path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15L6 16Zm4 4h4"/>',
};
const icon = (k, cls = 'ioIcon') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${ICONS[k]}</svg>`;

const CSS = `
body.ioShell{--io-char:#15120e;--io-char2:#1e1a14;--io-line:#5d4b31;--io-bronze:#a07a45;--io-gold:#cfae6b;--io-parch:#ece2cb;--io-mute:#b9ab8e;margin:0;padding:0;background:#120f0c}
body.ioShell>header,body.ioShell>#ambience,body.ioShell>#environment,body.ioShell>label,body.ioShell #nav{display:none!important}
body.ioShell #main{box-sizing:border-box;padding:76px 20px 40px 268px;max-width:1380px}
body.ioShell #main>section{border:1px solid var(--io-line);background:linear-gradient(180deg,#1d1913,#17140f);border-radius:8px;padding:18px 22px;margin:0}
body.ioShell .pageHero{min-height:0!important;height:auto;background:none!important;border:0!important;padding:0 0 10px!important;margin:0 0 14px!important;border-bottom:1px solid #3a3022!important;border-radius:0!important;display:block!important}
body.ioShell .pageHero span{display:none}
body.ioShell .pageHero h2{font-size:1.55rem;margin:0;color:var(--io-parch)}
.ioTop{position:fixed;top:0;left:0;right:0;height:58px;z-index:60;display:flex;align-items:center;gap:14px;padding:0 14px;box-sizing:border-box;background:linear-gradient(180deg,#1c1812,#15120e);border-bottom:1px solid var(--io-line);box-shadow:0 2px 14px #0007;color:var(--io-parch);font:14px/1.3 system-ui,sans-serif}
.ioBrand{font:600 .78rem/1 Georgia,serif;letter-spacing:.22em;color:var(--io-gold);white-space:nowrap;width:230px}
.ioStatus{flex:1;display:flex;align-items:center;gap:16px;min-width:0;overflow:hidden}
.ioStatus b{font-weight:600;color:var(--io-parch)}.ioStatus .io-k{color:var(--io-mute);font-size:.78rem;margin-right:4px}
.ioStat{white-space:nowrap}.ioDuty{color:var(--io-gold);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0;border-left:1px solid #3a3022;padding-left:14px}
.ioBell{position:relative;display:flex;align-items:center;gap:6px;background:none;border:1px solid var(--io-line);border-radius:6px;color:var(--io-parch);padding:6px 10px;cursor:pointer;min-height:36px}
.ioBell .ioBadge{background:#8f3a2b;color:#fff;border-radius:9px;font-size:.72rem;padding:1px 6px}
.ioIcon{width:22px;height:22px;flex:none}
#accountMenu{position:static!important}
.ioAccountMenu{position:relative}
.ioAccountMenu summary{list-style:none;cursor:pointer;display:flex;align-items:center;gap:8px;padding:4px 10px 4px 4px;border:1px solid var(--io-line);border-radius:22px;background:#1d1a14;color:var(--io-parch);font-weight:600;max-width:240px}
.ioAccountMenu summary::-webkit-details-marker{display:none}
.ioMono{width:30px;height:30px;border-radius:50%;display:grid;place-items:center;font:700 .82rem Georgia,serif;color:#1a140c;background:radial-gradient(circle at 35% 30%,#ecd59c,#a07a45);border:1px solid #6b5330;flex:none}
.ioAccountMenu summary .ioWho{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ioAccountList{position:absolute;right:0;top:calc(100% + 8px);width:280px;max-height:75vh;overflow:auto;display:flex;flex-direction:column;gap:4px;padding:10px;border:1px solid var(--io-line);border-radius:8px;background:#1b1712;box-shadow:0 10px 30px #000a;z-index:80}
.ioAccountList button,.ioAccountList summary{text-align:left;width:100%;background:none;border:1px solid transparent;border-radius:6px;color:var(--io-parch);padding:9px 10px;font:14px system-ui;cursor:pointer;min-height:40px}
.ioAccountList button:hover,.ioAccountList button:focus-visible{border-color:var(--io-line);background:#241f18}
.ioAccountList button:disabled{opacity:.6;cursor:default}
.ioAccountHead{margin:4px 10px 2px;font-size:.72rem;letter-spacing:.12em;text-transform:uppercase;color:var(--io-bronze)}
.ioAccountList hr{border:0;border-top:1px solid #3a3022;margin:6px 0}
.ioSound{padding:4px 10px;display:flex;flex-direction:column;gap:8px;font-size:13px;color:var(--io-mute)}
.ioSound button{border:1px solid var(--io-line)!important}
.ioSignOut{color:#e3a493!important}
.ioRail{position:fixed;top:58px;left:0;bottom:0;width:248px;z-index:50;box-sizing:border-box;padding:12px 10px 20px;overflow-y:auto;background:#17140f;border-right:1px solid var(--io-line);font:14px/1.3 system-ui}
.ioDest{display:flex;align-items:center;gap:10px;width:100%;padding:10px 12px;border:1px solid transparent;border-radius:7px;background:none;color:var(--io-mute);font:600 14px system-ui;cursor:pointer;text-align:left}
.ioDest:hover{color:var(--io-parch);background:#1f1b15}
.ioDest[aria-current=true]{color:var(--io-parch);border-color:var(--io-line);background:linear-gradient(90deg,#2a2218,#1d1913)}
.ioDest[aria-current=true] .ioIcon{color:var(--io-gold)}
.ioDest .ioBadge{margin-left:auto;background:#8f3a2b;color:#fff;border-radius:9px;font-size:.7rem;padding:1px 6px}
.ioSections{margin:4px 0 10px 18px;padding-left:12px;border-left:1px solid #3a3022}
.ioGroup{margin:10px 0 3px;font-size:.68rem;letter-spacing:.13em;text-transform:uppercase;color:var(--io-bronze)}
.ioSec{display:block;width:100%;text-align:left;background:none;border:0;border-radius:5px;padding:6px 8px;color:var(--io-mute);font:13.5px system-ui;cursor:pointer}
.ioSec:hover{color:var(--io-parch);background:#1f1b15}.ioSec[aria-current=true]{color:var(--io-gold);background:#231d15}
.ioSec.quiet{opacity:.55}
.ioRail button,.ioBottom button,.ioCrumb button,.ioTop button,.ioAccountList button,.ioSheet button{margin:0;min-width:0;box-shadow:none;text-transform:none;letter-spacing:normal}
.ioRail .ioSec,.ioSheet .ioSec{min-height:0;padding:6px 8px;line-height:1.35}
.ioSheet .ioSec{padding:11px 10px;font-size:15px}
.ioAccountMenu summary:focus-visible,.ioTop button:focus-visible,.ioRail button:focus-visible,.ioBottom button:focus-visible{outline:2px solid var(--io-gold);outline-offset:2px}
.ioFind{display:flex;align-items:center;gap:6px;margin:0 0 10px;padding:0 10px;border:1px solid var(--io-line);border-radius:7px;background:#120f0c;color:var(--io-mute)}
.ioFind input{flex:1;background:none;border:0;color:var(--io-parch);padding:9px 0;font:14px system-ui;outline:none;min-width:0}
.ioFindResults{margin:-4px 0 10px}
.ioCrumb{display:flex;position:fixed;top:58px;left:248px;right:0;z-index:45;height:40px;align-items:center;gap:10px;padding:0 20px;box-sizing:border-box;background:#17140fef;border-bottom:1px solid #3a3022;color:var(--io-mute);font:13px system-ui}
.ioCrumb .ioIconBtn{background:none;border:1px solid var(--io-line);border-radius:7px;color:var(--io-parch);min-height:30px;min-width:34px;padding:0 6px;cursor:pointer;display:inline-flex;align-items:center;gap:4px}
.ioCrumb .ioIconBtn:disabled{cursor:default}
.ioCrumb .ioPick{display:none}.ioCrumb .ioDutyM{display:none}
.ioTrail{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.ioTrail b{color:var(--io-parch);font-weight:600}
.ioWhere{margin-left:auto;color:var(--io-gold);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:40%}
body.ioShell #main{padding-top:112px!important}
.ioBottom{display:none}
.ioSheet{position:fixed;inset:0;z-index:90;display:none}
.ioSheet.open{display:block}
.ioSheet .ioScrim{position:absolute;inset:0;background:#000a}
.ioSheet .ioPanel{position:absolute;left:0;right:0;bottom:0;max-height:78vh;overflow:auto;background:#1a1611;border-top:1px solid var(--io-line);border-radius:14px 14px 0 0;padding:8px 16px 24px;box-shadow:0 -10px 30px #000a;animation:ioUp .18s ease-out}
.ioSheet .ioGrab{width:42px;height:4px;border-radius:2px;background:#4a3d2a;margin:4px auto 10px}
.ioSheetHead{display:flex;align-items:center;justify-content:space-between;color:var(--io-parch);font:600 16px Georgia,serif;margin-bottom:6px}
.ioIconBtn{background:none;border:1px solid var(--io-line);border-radius:7px;color:var(--io-parch);min-width:40px;min-height:40px;display:grid;place-items:center;cursor:pointer}
@keyframes ioUp{from{transform:translateY(24px);opacity:.4}to{transform:none;opacity:1}}
.ioPendingList{display:flex;flex-direction:column;gap:8px}
.ioPendingList button{display:flex;justify-content:space-between;align-items:center;text-align:left}
@media (prefers-reduced-motion:reduce){.ioSheet .ioPanel{animation:none}body.ioMapFirst .ioRail{transition:none}}
/* Map-first shell (#14a): on the atlas the map fills the view under the status bar. The rail folds to an icon
   column that opens as an overlay; the Back/breadcrumb bar floats over the map as a compact pill. */
body.ioShell.ioMapFirst #main>section.ioAtlasPage{top:58px;left:64px;right:0;bottom:0}
.ioRailToggle{display:none}
body.ioMapFirst .ioRail{width:64px;padding:10px 8px;overflow:hidden;transition:width .16s ease-out}
body.ioMapFirst .ioRail .ioDest{justify-content:center;padding:10px 0}
body.ioMapFirst .ioRail .ioDest>span:not(.ioBadge),body.ioMapFirst .ioRail .ioSections,body.ioMapFirst .ioRail .ioFind,body.ioMapFirst .ioRail .ioFindResults{display:none}
body.ioMapFirst .ioRail .ioDest .ioBadge{position:absolute;margin:0;transform:translate(12px,-10px)}
body.ioMapFirst .ioRailToggle{display:flex;align-items:center;justify-content:center;width:100%;min-height:40px;margin:0 0 8px;background:none;border:1px solid var(--io-line);border-radius:7px;color:var(--io-parch);cursor:pointer}
body.ioMapFirst.ioRailOpen .ioRail{width:248px;padding:12px 10px 20px;overflow-y:auto;box-shadow:8px 0 30px #000b}
body.ioMapFirst.ioRailOpen .ioRail .ioDest{justify-content:flex-start;padding:10px 12px}
body.ioMapFirst.ioRailOpen .ioRail .ioDest>span:not(.ioBadge),body.ioMapFirst.ioRailOpen .ioRail .ioSections,body.ioMapFirst.ioRailOpen .ioRail .ioFind{display:revert}
body.ioMapFirst.ioRailOpen .ioRail .ioFind{display:flex}body.ioMapFirst.ioRailOpen .ioRail .ioFindResults{display:block}
body.ioMapFirst.ioRailOpen .ioRail .ioDest .ioBadge{position:static;transform:none;margin-left:auto}
body.ioMapFirst .ioCrumb{top:68px;left:76px;right:auto;height:36px;max-width:calc(100vw - 600px);padding:0 12px 0 4px;border:1px solid var(--io-line);border-radius:18px;background:#17140fe6;box-shadow:0 4px 14px #0008}
body.ioMapFirst .ioCrumb .ioWhere{display:none}
body.ioMapFirst .ioCrumb .ioIconBtn{border:0;min-height:28px}
.ioResume{position:fixed;z-index:46;left:50%;bottom:22px;transform:translateX(-50%);display:flex;align-items:center;gap:8px;max-width:min(80vw,420px);padding:8px 8px 8px 16px;border:1px solid #8d7142;border-radius:20px;background:#1b1711f2;color:var(--io-parch);font:14px system-ui;box-shadow:0 6px 20px #000a}
.ioResume[hidden]{display:none}
/* Lane 34: #status (join story, errors) sits in flow before #main; under the shell it hid beneath the fixed bar and pushed
   every page down. Show it as a fixed, dismissible card below the bar/breadcrumb instead; empty, it takes no space. */
body.ioShell #status:empty{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);margin:0;padding:0}
body.ioShell #status:not(:empty){position:fixed;z-index:47;top:110px;left:268px;right:20px;bottom:auto;margin:0;max-height:40vh;overflow:auto;box-sizing:border-box;padding:12px 52px 12px 16px;border:1px solid #8d7142;border-radius:8px;background:#1b1711;color:var(--io-parch);box-shadow:0 8px 24px #000a;white-space:pre-line}
body.ioMapFirst #status:not(:empty){top:116px;left:76px}
.ioStatusX{position:fixed;z-index:48;top:116px;right:26px;background:none;border:0;color:var(--io-mute);cursor:pointer;min-width:36px;min-height:36px;margin:0;padding:0;display:grid;place-items:center;box-shadow:none}
body.ioMapFirst .ioStatusX{top:122px}
body.ioShell #status:empty~.ioStatusX{display:none}
.ioStatusX:focus-visible{outline:2px solid var(--io-gold);outline-offset:2px}
.ioResume .ioResumeGo{display:flex;align-items:center;gap:4px;background:none;border:0;color:var(--io-gold);font:600 14px system-ui;cursor:pointer;padding:4px 6px;margin:0;min-width:0;box-shadow:none;text-transform:none;letter-spacing:normal;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ioResume .ioResumeX{background:none;border:0;color:var(--io-mute);cursor:pointer;min-width:32px;min-height:32px;margin:0;padding:0;display:grid;place-items:center;box-shadow:none}
.ioResume .ioIcon{width:18px;height:18px}
.ioResume button:focus-visible,.ioRailToggle:focus-visible{outline:2px solid var(--io-gold);outline-offset:2px}
@media (max-width:899px){
  body.ioShell.ioMapFirst #main>section.ioAtlasPage{top:52px;left:0;bottom:64px}
  body.ioMapFirst .ioCrumb{top:58px;left:8px;right:8px;max-width:none;height:44px;padding:0 6px;border-radius:12px}
  .ioResume{bottom:76px}
}
@media (max-width:899px){
  body.ioShell #main{padding:106px 10px 84px}
  body.ioShell #main>section{padding:14px 14px;border-radius:6px}
  .ioTop{height:52px;gap:8px;padding:0 8px}
  .ioBrand,.ioRail{display:none}
  .ioStatus{gap:10px;font-size:12.5px}.ioStatus .io-k{font-size:10.5px;margin-right:2px}.ioStat.optional,.ioSeason{display:none}
  .ioDuty{display:none}
  .ioAccountMenu summary{padding:3px;border-radius:50%}.ioAccountMenu summary .ioWho{display:none}
  .ioAccountList{position:fixed;left:8px;right:8px;top:58px;width:auto}
  .ioBell{padding:6px 8px}
  .ioTrail,.ioWhere{display:none}
  body.ioShell #main{padding-top:106px!important}
  body.ioShell #status:not(:empty),body.ioMapFirst #status:not(:empty){top:108px;left:10px;right:10px;max-height:34vh}
  .ioStatusX,body.ioMapFirst .ioStatusX{top:114px;right:16px}
  .ioCrumb{display:flex;position:fixed;top:52px;left:0;right:0;z-index:55;height:46px;align-items:center;gap:8px;padding:0 8px;box-sizing:border-box;background:#17140fef;border-bottom:1px solid #3a3022;backdrop-filter:blur(6px)}
  .ioCrumb .ioPick{display:flex;flex:1;min-width:0;display:flex;align-items:center;gap:6px;background:none;border:1px solid var(--io-line);border-radius:7px;color:var(--io-parch);padding:0 10px;min-height:36px;font:600 14px system-ui;cursor:pointer;text-align:left}
  .ioCrumb .ioPick span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.ioCrumb .ioPick small{color:var(--io-bronze);font-weight:600}
  .ioCrumb .ioDutyM{display:inline;color:var(--io-gold);font-size:12px;max-width:38%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .ioBottom{display:flex;position:fixed;left:0;right:0;bottom:0;z-index:60;height:64px;padding-bottom:env(safe-area-inset-bottom);background:linear-gradient(0deg,#120f0c,#1b1712);border-top:1px solid var(--io-line)}
  .ioBottom button{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;background:none;border:0;color:var(--io-mute);font:600 11px system-ui;position:relative;cursor:pointer}
  .ioBottom button[aria-current=true]{color:var(--io-gold)}
  .ioBottom button[aria-current=true]::before{content:'';position:absolute;top:0;left:28%;right:28%;height:2px;background:var(--io-gold);border-radius:2px}
  .ioBottom .ioBadge{position:absolute;top:6px;left:56%;background:#8f3a2b;color:#fff;border-radius:9px;font-size:10px;padding:0 5px}
}
`;

// ---------------------------------------------------------------------------------------------------
const nav = {ready: false, current: null, lastByDest: {}, scroll: {}, depth: 0, s: null, ctx: null, initial: true, routes: ROUTES};
const $ = id => document.getElementById(id);
const h = (tag, cls, parent, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; parent?.append(e); return e; };
const sections = () => [...($('main')?.children ?? [])].filter(x => x.dataset?.page);
const sectionOf = page => sections().find(x => x.dataset.page === page);
const available = () => new Set(sections().map(x => x.dataset.page));
const isQuiet = sec => !!sec?.querySelector(':scope > .ioEmpty');
const store = {get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch {} }};

function build() {
  if (nav.ready) return;
  const style = h('style', null, document.head); style.textContent = CSS;
  document.body.classList.add('ioShell');
  const top = h('div', 'ioTop', null); top.setAttribute('role', 'banner');
  h('div', 'ioBrand', top, 'IRON OATH');
  nav.status = h('div', 'ioStatus', top); nav.status.setAttribute('aria-live', 'polite');
  nav.bell = h('button', 'ioBell', top); nav.bell.type = 'button'; nav.bell.onclick = () => go('Pending decisions');
  const acct = $('accountMenu') ?? h('div', null, null); acct.id = 'accountMenu'; top.append(acct);
  document.body.prepend(top);
  nav.rail = h('div', 'ioRail', document.body); nav.rail.setAttribute('role', 'navigation'); nav.rail.setAttribute('aria-label', 'Game destinations');
  nav.crumb = h('div', 'ioCrumb', document.body);
  nav.bottom = h('div', 'ioBottom', document.body); nav.bottom.setAttribute('role', 'navigation'); nav.bottom.setAttribute('aria-label', 'Game destinations (mobile)');
  nav.statusX = h('button', 'ioStatusX', document.body, icon('close')); nav.statusX.type = 'button'; nav.statusX.setAttribute('aria-label', 'Dismiss message');
  nav.statusX.onclick = () => { const st = $('status'); if (st) st.textContent = ''; };
  nav.sheet = h('div', 'ioSheet', document.body); nav.sheet.setAttribute('role', 'dialog'); nav.sheet.setAttribute('aria-modal', 'true');
  window.addEventListener('popstate', () => {
    if (nav.sheet.classList.contains('open')) { closeSheet(false); return; }
    const r = routeForHash(location.hash); nav.depth = Math.max(0, nav.depth - 1);
    if (r && r.page !== nav.current && available().has(r.page)) window.navigate(r.page, {fromHistory: true});
  });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    if (nav.sheet.classList.contains('open')) return closeSheet();
    if (document.body.classList.contains('ioRailOpen')) return setRailOpen(false);
    const d = document.querySelector('#accountMenu details[open]'); if (d) { d.open = false; d.querySelector('summary')?.focus(); }
  });
  document.addEventListener('click', e => { if (document.body.classList.contains('ioRailOpen') && !e.composedPath().includes(nav.rail)) setRailOpen(false); });
  document.addEventListener('click', e => { const d = document.querySelector('#accountMenu details[open]'); if (d && !d.contains(e.target)) d.open = false; });
  nav.ready = true;
}

function renderStatus() {
  const st = statusLine(nav.s), pend = pendingDecisions(nav.s).reduce((n, p) => n + p.count, 0);
  const fmt = v => Number(v).toLocaleString();
  nav.status.innerHTML = '';
  const add = (k, v, cls = 'ioStat') => { const e = h('span', cls, nav.status); e.innerHTML = (k ? `<span class="io-k">${k}</span>` : '') + `<b></b>`; e.querySelector('b').textContent = v; return e; };
  add('', st.place); add('Day', st.day); if (st.season) { const e = h('span', 'ioStat ioSeason', nav.status); e.textContent = st.season; }
  add('Gold', fmt(st.gold)); add('Food', fmt(st.food), 'ioStat optional'); add('Soldiers', fmt(st.soldiers), 'ioStat optional');
  if (st.duty) { const d = h('span', 'ioDuty', nav.status); d.textContent = st.duty; }
  // the bell's count belongs to the server decision inbox (#24 applyBadge); keep its badge and label once it has drawn one
  const served = nav.bell.dataset.ioServed === '1';
  if (!served) { nav.bell.innerHTML = icon('bell') + (pend ? `<span class="ioBadge">${pend}</span>` : ''); nav.bell.setAttribute('aria-label', pend ? pend + ' decisions await you' : 'No pending decisions'); }
  else if (!nav.bell.querySelector('svg')) nav.bell.insertAdjacentHTML('afterbegin', icon('bell'));
  nav.pending = pend; nav.duty = st.duty;
}

if (typeof window !== 'undefined') window.addEventListener?.('io:purse', e => { if (nav.s?.actor && nav.ready && Number.isFinite(e.detail?.gold)) { nav.s.actor.gold = e.detail.gold; renderStatus(); } });

function renderAccount() {
  const s = nav.s, box = $('accountMenu'); box.replaceChildren(); box.hidden = false;
  const d = h('details', 'ioAccountMenu', box), sum = h('summary', null, d);
  const initials = (s.actor.name ?? '?').split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase();
  sum.innerHTML = `<span class="ioMono" aria-hidden="true"></span><span class="ioWho"></span>`;
  sum.querySelector('.ioMono').textContent = initials; sum.querySelector('.ioWho').textContent = s.actor.name;
  sum.setAttribute('aria-label', 'Account and characters: ' + s.actor.name);
  const list = h('div', 'ioAccountList', d);
  const item = (text, fn, cls) => { const b = h('button', cls, list); b.type = 'button'; b.textContent = text; b.onclick = fn; return b; };
  item('Character profile', () => { d.open = false; go('Overview'); });
  h('p', 'ioAccountHead', list).textContent = 'Switch character';
  for (const c of s.characters ?? []) {
    const here = c.id === s.actor.id;
    const b = item((here ? '✓ ' : '') + c.name + (c.alive ? '' : ' (deceased)'), async () => {
      b.disabled = true;
      try { await nav.ctx.api('/character/select', {id: c.id}); d.open = false; await nav.ctx.refresh(); } catch (e) { import('/ui-kit.js').then(k => k.askConfirm(e.message, {title: 'Could not switch character', confirmLabel: 'OK'})); b.disabled = false; }
    });
    b.disabled = here || !c.alive; if (b.disabled) b.title = here ? 'You are playing this character now' : c.name + ' has died; a deceased character cannot be played';
  }
  // Characters on the other accounts of the same password sign-in (account-ui.js / login.js), loaded on first open.
  const linked = h('div', null, list); let linkedLoaded = false;
  d.addEventListener('toggle', () => {
    if (!d.open || linkedLoaded) return; linkedLoaded = true;
    import('/account-ui.js?v=3').then(async m => {
      const chars = await m.linkedCharacters(), mine = chars.find(c => c.current)?.accountId;
      for (const c of chars.filter(c => c.accountId !== mine)) {
        const b = h('button', null, linked); b.type = 'button'; b.textContent = c.name + (c.alive ? '' : ' (deceased)'); b.disabled = !c.alive;
        b.onclick = async () => { b.disabled = true; try { await m.switchTo(c); d.open = false; } catch (e) { import('/ui-kit.js').then(k => k.askConfirm(e.message, {title: 'Could not switch character', confirmLabel: 'OK'})); b.disabled = false; } };
      }
    }).catch(() => {});
  });
  h('hr', null, list);
  item('Account settings', () => { d.open = false; go('Account'); });
  item('Notifications', () => { d.open = false; import('/account-ui.js?v=3').then(m => m.openNotifications()).catch(e => import('/ui-kit.js').then(k => k.askConfirm(e.message, {title: 'Unavailable', confirmLabel: 'OK'}))); });
  item('Sign-in & security', () => { d.open = false; import('/account-ui.js?v=3').then(m => m.openSettings()).catch(e => import('/ui-kit.js').then(k => k.askConfirm(e.message, {title: 'Unavailable', confirmLabel: 'OK'}))); });
  // The original sound controls (with their listeners) live in one persistent box that is re-attached, never rebuilt.
  if (!nav.soundBox) { nav.soundBox = h('details', null, null); h('summary', null, nav.soundBox).textContent = 'Sound & music'; const sbox = h('div', 'ioSound', nav.soundBox);
    for (const el of [$('ambience'), $('environment'), $('musicChoice')?.closest('label'), $('musicVolume')?.closest('label')]) if (el) sbox.append(el); }
  list.append(nav.soundBox);
  h('hr', null, list);
  const leave = async btn => {
    btn.disabled = true;
    try { await nav.ctx.api('/logout', {}); } catch {}
    try { sessionStorage.removeItem('token'); localStorage.removeItem('token'); } catch {}
    location.hash = ''; location.reload();
  };
  const saveExit = item('Save and exit', async () => { saveExit.textContent = 'Saving…'; try { await nav.ctx.api('/state'); } catch {} leave(saveExit); });
  saveExit.title = 'Your progress is saved by the server after every action; this confirms it and signs you out.';
  const out = item('Log out', () => leave(out), 'ioSignOut');
}

function groupsFor(dest, have) {
  const groups = [];
  for (const r of ROUTES) if (r.dest === dest && have.has(r.page)) {
    let g = groups.find(x => x.name === r.group); if (!g) groups.push(g = {name: r.group, routes: []}); g.routes.push(r);
  }
  for (const p of have) if (!byPage.has(p) && dest === 'character') { let g = groups.find(x => x.name === 'Other'); if (!g) groups.push(g = {name: 'Other', routes: []}); g.routes.push(routeForPage(p)); }
  return groups;
}

function sectionButton(r, parent, onPick) {
  const b = h('button', 'ioSec', parent); b.type = 'button'; b.textContent = r.label; b.dataset.page = r.page;
  b.setAttribute('aria-current', String(r.page === nav.current));
  if (isQuiet(sectionOf(r.page))) { b.classList.add('quiet'); b.title = 'Nothing here yet'; }
  b.onclick = () => { onPick?.(); go(r.page); };
  return b;
}

function searchBox(parent, onPick) {
  const f = h('label', 'ioFind', parent, icon('search')), input = h('input', null, f);
  input.type = 'search'; input.placeholder = 'Find a place in the game…'; input.setAttribute('aria-label', 'Find a game section');
  const res = h('div', 'ioFindResults', parent);
  input.oninput = () => {
    res.replaceChildren(); const q = input.value.trim().toLowerCase(); if (!q) return;
    const have = available();
    for (const r of ROUTES.filter(r => have.has(r.page) && (r.label + ' ' + r.page + ' ' + r.group + ' ' + r.keywords).toLowerCase().includes(q)).slice(0, 8)) {
      const b = sectionButton(r, res, onPick); b.textContent = r.label + ' · ' + (DESTINATIONS.find(d => d.id === r.dest)?.label ?? 'Account');
    }
    if (!res.children.length) h('p', 'ioGroup', res).textContent = 'No match';
  };
  return input;
}

function renderRail() {
  const have = available(), cur = routeForPage(nav.current ?? 'Overview');
  nav.rail.replaceChildren();
  const open = document.body.classList.contains('ioRailOpen');
  const tog = h('button', 'ioRailToggle', nav.rail, icon(open ? 'close' : 'menu')); tog.type = 'button';
  tog.setAttribute('aria-expanded', String(open)); tog.setAttribute('aria-label', open ? 'Close the menu' : 'Open the menu');
  tog.onclick = () => setRailOpen(!document.body.classList.contains('ioRailOpen'));
  searchBox(nav.rail);
  for (const d of DESTINATIONS) {
    const b = h('button', 'ioDest', nav.rail, icon(d.id) + `<span>${d.label}</span>`); b.type = 'button'; b.title = d.hint;
    b.setAttribute('aria-current', String(cur.dest === d.id));
    if (d.id === 'journal' && nav.pending) h('span', 'ioBadge', b).textContent = nav.pending;
    b.onclick = () => openDestination(d.id);
    if (cur.dest !== d.id) continue;
    const box = h('div', 'ioSections', nav.rail);
    for (const g of groupsFor(d.id, have)) { h('div', 'ioGroup', box).textContent = g.name; for (const r of g.routes) sectionButton(r, box); }
  }
  // bottom bar (mobile)
  nav.bottom.replaceChildren();
  for (const d of DESTINATIONS) {
    const b = h('button', null, nav.bottom, icon(d.id) + `<span>${d.label}</span>`); b.type = 'button'; b.setAttribute('aria-label', d.label);
    b.setAttribute('aria-current', String(cur.dest === d.id));
    if (d.id === 'journal' && nav.pending) h('span', 'ioBadge', b).textContent = nav.pending;
    b.onclick = () => (cur.dest === d.id ? openSheet(d.id) : openDestination(d.id));
  }
  // section bar (mobile): back, section picker, current duty
  nav.crumb.replaceChildren();
  const back = h('button', 'ioIconBtn', nav.crumb, icon('back')); back.type = 'button'; back.setAttribute('aria-label', 'Back');
  back.disabled = !canGoBack(); back.style.opacity = back.disabled ? .35 : 1; back.onclick = goBack;
  back.title = back.disabled ? 'You are at the start of ' + (DESTINATIONS.find(d => d.id === cur.dest)?.label ?? 'this section') : 'Back to the previous page';
  const dest = DESTINATIONS.find(d => d.id === cur.dest);
  // desktop: where you are in the game, and where your character is in the world
  const trail = h('span', 'ioTrail', nav.crumb); trail.append((dest?.label ?? 'Account') + ' › ' + cur.group + ' › '); h('b', null, trail).textContent = cur.label;
  const st = statusLine(nav.s), where = h('span', 'ioWhere', nav.crumb); const at = window.__ioWhere?.region === nav.s?.region?.id ? window.__ioWhere.name : null; // the settlement, read by integration-ui from /exploration
  where.textContent = st.duty ?? (at ? 'Your character is at ' + at + ', ' + st.place : st.place ? 'Your character is in ' + st.place : '');
  const pick = h('button', 'ioPick', nav.crumb); pick.type = 'button';
  pick.innerHTML = `<small></small><span></span><span aria-hidden="true">▾</span>`;
  pick.querySelector('small').textContent = (dest?.label ?? 'Account') + ' ›'; pick.querySelector('span').textContent = cur.label;
  pick.setAttribute('aria-label', 'Choose a section of ' + (dest?.label ?? 'Account') + ', current: ' + cur.label);
  pick.onclick = () => openSheet(cur.dest);
  if (nav.duty) { const m = h('span', 'ioDutyM', nav.crumb); m.textContent = nav.duty; }
}

function openDestination(dest) {
  const have = available(), last = nav.lastByDest[dest] ?? store.get('io.nav.' + dest);
  const first = groupsFor(dest, have)[0]?.routes[0]?.page;
  go(last && have.has(last) && routeForPage(last).dest === dest ? last : first);
}

function openSheet(dest) {
  const sh = nav.sheet; sh.replaceChildren();
  const scrim = h('div', 'ioScrim', sh); scrim.onclick = () => closeSheet();
  const p = h('div', 'ioPanel', sh); h('div', 'ioGrab', p);
  const head = h('div', 'ioSheetHead', p); h('span', null, head).textContent = DESTINATIONS.find(d => d.id === dest)?.label ?? 'Account';
  const x = h('button', 'ioIconBtn', head, icon('close')); x.type = 'button'; x.setAttribute('aria-label', 'Close'); x.onclick = () => closeSheet();
  searchBox(p, () => closeSheet(false));
  for (const g of groupsFor(dest, available())) { h('div', 'ioGroup', p).textContent = g.name; for (const r of g.routes) sectionButton(r, p, () => closeSheet(false)); }
  sh.classList.add('open'); history.pushState({ioSheet: true}, '', location.href); nav.sheetPushed = true;
  x.focus();
}
function closeSheet(viaHistory = true) {
  nav.sheet.classList.remove('open');
  if (nav.sheetPushed) { nav.sheetPushed = false; if (viaHistory) history.back(); else history.replaceState(null, '', location.href); }
}

const canGoBack = () => nav.depth > 0 || (nav.current && routeForPage(nav.current).page !== firstOf(routeForPage(nav.current).dest));
const firstOf = dest => groupsFor(dest, available())[0]?.routes[0]?.page;
function goBack() {
  if (nav.depth > 0) return history.back();
  const r = routeForPage(nav.current), up = firstOf(r.dest === 'account' ? 'character' : r.dest);
  if (up && up !== nav.current) go(up);
}

function renderPending() {
  const sec = sectionOf('Pending decisions'); if (!sec) return;
  sec.querySelector('.ioPendingList')?.remove();
  const box = h('div', 'ioPendingList', sec), items = pendingDecisions(nav.s);
  const st = statusLine(nav.s);
  if (st.duty) { const b = h('button', null, box); b.type = 'button'; b.textContent = st.duty + ' →'; b.onclick = () => go('Military'); }
  for (const p of items) { const b = h('button', null, box); b.type = 'button'; b.textContent = p.count + ' ' + p.text + ' →'; b.onclick = () => go(p.page); }
  if (!items.length && !st.duty) h('p', 'ioEmpty', box).textContent = 'No decisions await you. Offers, requests and proposals from other characters will appear here.';
}

function ensurePendingSection() {
  const main = $('main'); if (!main || sectionOf('Pending decisions')) return;
  const sec = h('section', null, main); sec.dataset.page = 'Pending decisions'; sec.hidden = true;
  const hero = h('div', 'pageHero', sec); h('span', null, hero).textContent = 'Journal'; h('h2', null, hero).textContent = 'Pending decisions';
}

// Map-first shell (#14a): on the atlas the rail is an icon column that opens over the map.
function setRailOpen(on) {
  document.body.classList.toggle('ioRailOpen', !!on); renderRail();
  if (on) nav.rail.querySelector('.ioFind input')?.focus(); else nav.rail.querySelector('.ioRailToggle')?.focus();
}
function setMapFirst(on) {
  document.body.classList.toggle('ioMapFirst', on);
  if (!on) document.body.classList.remove('ioRailOpen');
}

// "Continue: <last page>" (#14a): the game still opens on the atlas, and offers one tap back to the page you
// last used away from it in your previous visit. Pure, tested in Node.
export function resumePage({previous = null, landed = null, have = new Set()} = {}) {
  return previous && previous !== 'Map' && previous !== landed && have.has(previous) ? previous : null;
}
function renderResume() {
  nav.resumeEl ??= h('div', 'ioResume', document.body);
  const el = nav.resumeEl, page = nav.resume, show = !!page && nav.current === 'Map';
  el.hidden = !show; if (!show) return;
  el.setAttribute('role', 'region'); el.setAttribute('aria-label', 'Continue where you left off');
  el.replaceChildren();
  const r = routeForPage(page);
  const go_ = h('button', 'ioResumeGo', el); go_.type = 'button'; go_.append('Continue: ' + r.label); go_.insertAdjacentHTML('beforeend', icon('resume'));
  go_.onclick = () => { nav.resume = null; renderResume(); go(page); };
  const x = h('button', 'ioResumeX', el, icon('close')); x.type = 'button'; x.setAttribute('aria-label', 'Dismiss');
  x.onclick = () => { nav.resume = null; renderResume(); };
}

// Where the game opens after sign-in or choosing a character (task #7: the atlas is the game's front door).
// A deep link always wins; otherwise the strategic atlas. (The Rite of Becoming is offered to every new adult
// with no deadline and does not block play, so it does not hold the player on the profile; it stays one tap
// away there.) Pure, tested in Node.
export function landingPage({deep = null, requested = 'Overview', have = new Set()} = {}) {
  if (deep && have.has(deep)) return deep;
  if (have.has('Map')) return 'Map';
  return have.has(requested) ? requested : [...have][0] ?? requested;
}

// Show a page. Returns true when that exact page exists. Called by mobile.html's navigate().
export function show(page, {fromHistory = false} = {}) {
  build();
  const have = available();
  if (nav.initial) { // first render: a deep link, else the atlas (landingPage)
    nav.initial = false;
    const previous = store.get('io.nav.away') ?? store.get('io.nav.last');
    page = landingPage({deep: routeForHash(location.hash)?.page, requested: page, have});
    nav.resume = resumePage({previous, landed: page, have});
    fromHistory = true;
  }
  const exact = have.has(page);
  if (!exact) page = have.has(nav.current) ? nav.current : (have.has('Overview') ? 'Overview' : [...have][0]);
  if (!page) return false;
  const prev = nav.current;
  if (prev && prev !== page) nav.scroll[prev] = window.scrollY;
  for (const sec of sections()) sec.hidden = sec.dataset.page !== page;
  nav.current = page; window.setActivePage?.(page);
  const r = routeForPage(page);
  nav.lastByDest[r.dest] = page; store.set('io.nav.' + r.dest, page); store.set('io.nav.last', page);
  if (page !== 'Map') { store.set('io.nav.away', page); if (prev && prev !== page) nav.resume = null; } // once you move on, the offer has served
  setMapFirst(page === 'Map'); if (prev !== page) document.body.classList.remove('ioRailOpen');
  const hash = '#/' + r.id;
  if (location.hash !== hash) {
    if (fromHistory || !prev) history.replaceState(null, '', hash);
    else { history.pushState(null, '', hash); nav.depth++; }
  }
  renderRail(); renderResume();
  document.title = r.label + ' · Iron Oath';
  const y = prev === page ? (nav.refreshY ?? window.scrollY) : (nav.scroll[page] ?? 0);
  nav.refreshY = null;
  requestAnimationFrame(() => { window.scrollTo(0, y); if (page === 'Map') window.dispatchEvent(new Event('resize')); });
  return exact;
}
export function go(page) { return window.navigate ? (window.navigate(page), sectionOf(page) != null) : show(page); }
export function saveScroll() { nav.refreshY = window.scrollY; }

// --- Shell hook for map-first flyouts (lane #60) ----------------------------------------------------------------
// window.IronShell.mountFlyout(el, {anchor}) docks `el` in one fixed host above the page; the atlas map is never touched
// or remounted by opening/closing it. saveView()/restoreView() capture/put back the atlas camera, selection (open
// place card) and route lines through window.IronAtlas (atlas-client.js). Nothing here pauses or mutates game state.
// Anchors (one host, #ioFlyoutHost, shown only on the Map page):
//   'dock'  desktop (>=900px): bottom-right of the viewport (right 14px, bottom 18px, 296px wide). The #51 place card is
//           itself right-docked on desktop (about 560px wide), so while a card is open at >=1100px the flyout slides to the
//           LEFT of the card (right edge = card left edge - 12px) and rises above the card scrim so it stays usable; below
//           1100px the card's scrim covers it until the card closes.
//   'sheet' phone (<900px): a bottom sheet sitting above the 64px nav bar, capped at 56vh. While the place card (an
//           82vh bottom sheet) is open the collapsed button is hidden; an open panel stays put under the scrim.
// Either anchor lifts above the one-time release notice (#ioNotices, fixed bottom-right) while that is showing.
const FLYOUT_CSS = `
#ioFlyoutHost{position:fixed;z-index:840;pointer-events:none;right:14px;bottom:calc(18px + var(--io-lift,0px));width:296px}
#ioFlyoutHost>*{pointer-events:none}
#ioFlyoutHost .ioFlyRoot{position:static;pointer-events:none;display:flex;justify-content:flex-end}
#ioFlyoutHost .ioFlyRoot>*{pointer-events:auto}
#ioFlyoutHost .ioFlyPanel{box-sizing:border-box}
body:not(.ioMapFirst) #ioFlyoutHost{display:none}
@media (min-width:1100px){body.ioCardOpen #ioFlyoutHost{z-index:4001}}
@media (max-width: 899px){
  #ioFlyoutHost{left:10px;right:10px;width:auto;bottom:calc(64px + env(safe-area-inset-bottom,0px) + 10px + var(--io-lift,0px))}
  #ioFlyoutHost .ioFlyRoot.open{display:block}
  #ioFlyoutHost .ioFlyPanel{max-height:56vh}
  body.ioCardOpen #ioFlyoutHost .ioFlyBtn{visibility:hidden}
}`;
let flyoutHost = null, flyoutObservers = [];
function syncFlyoutHost() {
  if (!flyoutHost?.isConnected) return;
  const card = document.querySelector('.ioKitSheet .ioSheetCard'), notice = document.getElementById('ioNotices');
  document.body.classList.toggle('ioCardOpen', !!document.querySelector('.ioKitSheet'));
  flyoutHost.style.setProperty('--io-lift', notice && !notice.hidden ? (notice.offsetHeight + 12) + 'px' : '0px');
  const left = card && innerWidth >= 1100 ? card.getBoundingClientRect().left : null;
  flyoutHost.style.right = left != null && left > 0 ? Math.max(14, innerWidth - left + 12) + 'px' : '';
}
export function mountFlyout(el, {anchor = 'auto'} = {}) {
  if (typeof document === 'undefined' || !el) return null;
  if (!document.getElementById('ioFlyoutCss')) { const st = document.createElement('style'); st.id = 'ioFlyoutCss'; st.textContent = FLYOUT_CSS; document.head.append(st); }
  if (!flyoutHost?.isConnected) {
    flyoutHost = document.createElement('div'); flyoutHost.id = 'ioFlyoutHost'; document.body.append(flyoutHost);
    for (const o of flyoutObservers) o.disconnect();
    const bodyMo = new MutationObserver(() => { syncFlyoutHost(); requestAnimationFrame(syncFlyoutHost); });
    bodyMo.observe(document.body, {childList: true});
    flyoutObservers = [bodyMo];
    const notice = document.getElementById('ioNotices');
    if (notice) { const mo = new MutationObserver(syncFlyoutHost); mo.observe(notice, {attributes: true, attributeFilter: ['hidden'], childList: true}); flyoutObservers.push(mo); }
    addEventListener('resize', syncFlyoutHost); flyoutObservers.push({disconnect: clearInterval.bind(null, setInterval(syncFlyoutHost, 1000))}); syncFlyoutHost();
  }
  const phone = typeof matchMedia === 'function' && matchMedia('(max-width: 899px)').matches;
  flyoutHost.dataset.anchor = anchor === 'auto' ? (phone ? 'sheet' : 'dock') : anchor;
  flyoutHost.append(el);
  return {host: flyoutHost, anchor: flyoutHost.dataset.anchor, destroy() { el.remove(); }};
}
export function saveView() { return window.IronAtlas?.saveView?.() ?? null; }
export function restoreView(view) { return view ? (window.IronAtlas?.restoreView?.(view) ?? false) : false; }

// Behind IRON_OATH_MAP_FLYOUT (server env, default off; read from GET /shell-flags): mount Gravity's quick wardrobe
// flyout. Off means this does nothing at all: no host, no module load, no request beyond the flag read.
let flyoutStarted = false;
async function maybeMountFlyout(ctx) {
  if (flyoutStarted || typeof fetch !== 'function') return;
  flyoutStarted = true;
  try {
    const flags = await fetch('/shell-flags', {cache: 'no-store'}).then(r => r.ok ? r.json() : {}).catch(() => ({}));
    if (!flags.mapFlyout) return;
    const slot = document.createElement('div'); slot.dataset.flyoutSlot = '1';
    mountFlyout(slot, {anchor: 'auto'});
    const m = await import('/wardrobe-flyout.js?v=3');
    window.__ioFlyout = m.mountWardrobeFlyout(slot, {api: ctx.api, shell: window.IronShell});
  } catch (e) { console.warn('Map flyout unavailable', e); }
}

// Lane #64: the cinematic page shell, behind IRON_OATH_CINEMATIC_SHELL (server env, default off; GET /shell-flags).
// Off means nothing at all: page-shell.js is never requested, no class, style or element is added. Pure, tested.
let cineFlag = null;
export async function cinematicGate({fetchImpl = globalThis.fetch, load = () => import('/page-shell.js?v=1')} = {}) {
  cineFlag ??= Promise.resolve().then(() => fetchImpl('/shell-flags', {cache: 'no-store'})).then(r => r.ok ? r.json() : {}).then(f => f?.cinematicShell === true).catch(() => false);
  if (!(await cineFlag)) return null;
  return load();
}
export function resetCinematicGate() { cineFlag = null; }

// Called by mobile.html after each full render of the game panels.
export function mount(ctx) {
  build();
  maybeMountFlyout(ctx);
  nav.ctx = ctx; nav.s = ctx.s;
  ensurePendingSection();
  renderStatus(); renderAccount(); renderPending();
  if (nav.current) renderRail();
  cinematicGate().then(m => m?.mountCinematicShell(ctx)).catch(e => console.warn('Cinematic shell unavailable', e));
  return nav;
}

if (typeof window !== 'undefined') { window.IronNav = Object.assign(nav, {show, go, mount, saveScroll, routes: ROUTES, routeForPage}); window.IronShell = {mountFlyout, saveView, restoreView}; }
