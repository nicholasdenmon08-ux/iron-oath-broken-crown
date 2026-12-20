# Age of Knowledge — foundations

Module: `knowledge.js` (renderer-independent, server-authoritative). Tests: `tests/knowledge.test.js`.
No edits were made to `institutions.js`, `chronicles.js`, `server.js` or `world.js`; the module reads their
state and extends the Grand Library through its own records.

## Status

| Area | Status |
|---|---|
| Persistent manuscripts, copies, provenance, access levels, derived works | Implemented + unit tested |
| Authorship lifecycle (research → daily progress → completion), co-authors, commentary, translation, compendium | Implemented + unit tested |
| Study (knowledge transfer), copying, restoration, donation, grants | Implemented + unit tested |
| Decay, inheritance by spouse, bequest to the Grand Library, loss of all copies | Implemented + unit tested |
| Grand Library catalogue, acquisitions, access rules, destruction/recovery link | Implemented + unit tested |
| Privacy-safe chronicle manuscripts (compile-time and view-time redaction) | Implemented + unit tested |
| NPC autonomous authorship, copying, chronicling | Implemented + seeded simulations |
| Mentorship hook `teachKnowledge` | Hook implemented + tested; calling it is owned by the mentorship system |
| Server routes, world tick call, client UI | Integrated (`/knowledge`, `knowledgeTick`, Guilds panel) |
| Reliability classes (documented / recollection / disputed / scholarly), memoirs, partisan accounts | Implemented + tested (`tests/library.test.js`) |
| Archival deposit API for other systems (heirlooms, battles, deeds) | Implemented + tested (`depositRecord`) |
| Grand Library as a walkable destination (reading room, scriptorium, archive, scholars' gallery) | Implemented (`library.js`, `library-ui.js`); browser captures in `docs/screenshots/library/` |
| Resident scholars' daily study and teaching, stipends, keeper admissions and recruitment | Implemented + tested |
| Rowan's motive-driven keeper choices, correspondence for missing works, Keeper's Summons | Implemented + tested |
| Knowledge influence (profession, agriculture, governance, diplomacy, military), capped | Functions + tests; only the profession bonus is wired (see below) |
| Universities, schools of thought, censorship, printing, book trade prices | Planned |

## State schema (`w.knowledge`, created lazily)

```
version, serial, copySerial, projectSerial, lastDay, lastDecay, dirty
manuscripts[ms-N]: {id,title,baseTitle,field,form,authors[],anonymous,day,started,language,quality(1-100),
                    access:'public'|'restricted'|'secret',status:'extant'|'lost',lostDay?,copies[cp-N],
                    derivedFrom[ms],provenance[{day,event,actor?,holder?,copy?,via?}],grants[actorId],
                    region,venue, (chronicle) entries[],covers{from,to,region},truncated}
copies[cp-N]:       {id,manuscript,holder,made,scribe,autograph,condition(0-100),fidelity(40-100),destroyed?,provenance[]}
                    holder ∈ 'actor:<id>' | 'grand-library' | 'institution:<id>' | 'place:<religiousPlaceId>'
projects[proj-N]:   {kind:'author'|'copy',status,actor,coauthors[],field,form,source,sourceManuscript,language,venue,
                     region,started,progress,required,stalled,access,anonymous,open,deposit,destination,courier,...}
learning[actorId]:  {fields{field:level},read{ms:sessions},reputation,authored[],lastStudy,taught{field:day}}
regionLevels[region][field], institutionLevels[holder][field], frontier[field]
library: {acquisitions[{day,copy,manuscript,via,by,keeper:'rowan'}], lossProcessed, recoveredSeen}
chronicleCursor[region], events[] (≤500), npc{candidates[≤500],indexedDay}
```

### Migration
`migrateKnowledge(w)` only adds missing containers/fields (`??=`); it never deletes or rewrites existing values,
is idempotent (tested on a seeded world and on an older partial schema), and is called lazily by every entry
point, so existing saves load unchanged. Optionally it can be added to `alpha-integrity.js#migrateWorld`
(not required). `recoveredSeen` starts at the library's current `recoveredManuscripts` so historic decorative
recoveries never conjure manuscripts.

## Model

* **Fields** (canonical): letters, history, theology, law, medicine, herbalism, natural philosophy, astronomy,
  agriculture, engineering, commerce, navigation, geography, military science, arcana, languages.
* **Knowledge** of a field = max(learned level, base from professions). Base: active profession mapped to the
  field → `15 + mastery/2 + level×6` (inactive halves). Literate professions (scholar, clergy, physician,
  diplomat, sorcerer, merchant, household, seer) have letters ≥ 25; NPCs with the `knowledge` ambition gain
  letters/history/natural philosophy 18–30 by age. Literacy = letters ≥ 20; scribe = letters ≥ 30 or scholar/clergy.
* **Forms**: primer 20 days, treatise 30, compendium 60 (requires study of 2 works in the field), commentary 15
  (source), translation 20 (source + languages ≥ 30, target = a canonical region culture), chronicle 25 (history).
* **Titles** are composed only from vocabulary: `The <Region> Treatise on <Field>`, `Commentary upon <root title>`,
  `<root title>, rendered in the <Culture> tongue`, `Chronicle of <Region>, Days a to b`, with roman ordinals
  for repeats. Players never type text.
* **Progress per day**: author `0.75 + knowledge/200 + venue (library .5, institution/scriptorium .25) + .15 per
  co-author present`; copy `1 + letters/200 + venue/2`. A player may `work` once a day for +1. Stalls when the
  author is travelling, captive, or away from the chosen venue; abandoned after 60 stalled days or death.
* **Quality**: `knowledge×.55 + mastery×.15 + venue bonus (library 10, other 5) + 2×works studied (≤5) +
  3×co-author + source quality×(.2 commentary / .1 other) ± 5 deterministic`; translations ≤ source quality.
* **Reputation**: +quality/10 lead, +quality/20 co-author, +1 when cited by a derived work, +0.2 per copy made.
  Standing: Unknown, Noted (5), Respected (20), Eminent (50), Illustrious (100).
* **Study**: gain `max(.2,(ceiling−knowledge)×.08) × venue (library 1.5, institution 1.25, scriptorium 1.2) ×
  language (1 / .8 with languages ≥ 30 / .3) ÷ (1+.25×previous sessions)`, ceiling = quality×fidelity, max 5,
  once per day. Primers need no literacy and teach letters (to 30).
* **Teaching hook**: `teachKnowledge(w, mentorId, studentId, field)` — adult mentor, same region, both free,
  gap ≥ 10, gain `clamp(gap×.06, .5, 4)`, once per student/field/day.
* **Decay per day** (applied every 30 days): personal .02, unattended (dead holder) .05, Grand Library .005,
  institution .006, scriptorium .008, +.05 under siege, closed house .1. Dead holder's copy passes to a living
  spouse, otherwise (non-secret, library region) is bequeathed to the Grand Library. Condition 0 = destroyed;
  no surviving copies = manuscript `lost` (readers keep what they learned).
* **Field levels**: per region and per holding institution = best `quality×fidelity` of surviving non-secret copies.

## Grand Library of Nicholi De'mon
Extends the canonical record created by `institutions.js#libraryTick` (`grand-library`, name, founder,
keeper `rowan`, Rowan's `enduringOath: 'preserve-grand-library'` — untouched). Holdings are exactly the
`copies` whose holder is `grand-library`; acquisitions arrive only by author deposit, donation, bequest, or a
real scribe's copy (including commissioned copies couriered from other regions). `libraryIntegrity(w)` asserts
every holding/acquisition maps to a real copy and manuscript. Rowan's oath shapes acquisition policy (works
the library lacks, endangered works first) and is recorded as `keeper:'rowan'`; Rowan performs no actions,
preserving Rowan's autonomy. When the existing crisis system sets `archiveLost`, shelved copies lose 70
condition (fragile survive); each `recoveredManuscripts` increment revives the best real destroyed copy at 20.
Study at the library: ×1.5 learning, +.5 research speed, +10 quality.

Access rules: public — any visitor present, including young readers; restricted — authors, granted adults,
the holding house's members/alumni/patrons/keeper (scriptoria: local clergy); secret — authors, granted
adults and private holders only, never shelved, existence hidden from everyone else (`Manuscript not found`).

## Privacy rules (chronicles and views)
`redactChronicle(w, events)` keeps only whitelisted public event types (death, marriage, coming-of-age,
food-shortage, food-recovery, sovereignty-changed, institution-threatened, manuscript-authored/lost,
library-acquisition), and drops:
* protected/orphaned heirs (`hiddenHeirs(w, null)` — strict even for guardians), concealed/hidden/incognito/
  disguised characters, anyone currently a minor (so no births or child details), players who have not opted in
  with `shareLifeNews === true`;
* whole marriages if either spouse is non-public (no half-revealed unions); courtship/romance types never pass;
* military movement types (march, army, levy…) and all numeric/economic payload (gold, treasury, amounts) —
  entries contain only day, type, region, public names and manuscript titles.
Redaction runs at compile time and again at view time. Views never reveal private holders (shown as
"a private collection"), anonymous authors, or provenance actors other than the viewer and named authors.

## Actions (`knowledgeAction(w, actorId, body, secret)`)
`research {form, field?, venue?, source?, language?, access?, anonymous?, open?, deposit?}`, `work`, `join {project}`,
`abandon`, `study {copy}`, `copy {copy, destination:'self'|'venue'|'grand-library'}`, `restore {copy}`,
`donate {copy, to}`, `grant {manuscript, other}`, `setAccess {manuscript, level}`.
All check: alive, not captive, not travelling (exploration journey or `w.travel`), presence at the venue
(region; for scriptoria also the recorded settlement location), adult-only except studying public works,
literacy/scribe skill, funds, one project at a time, and the 3-turn daily budget (`spendTurn`).
Costs (to the regional treasury via `transferGold`, so they appear in the economic ledger): research 2 gold,
copy 3, restore 2. NPCs only start if they hold ≥ 20 gold (≥ 30 to fund a copy).

## NPC autonomy (`knowledgeTick`, weekly)
Candidate index (≤ 500 literate adult NPCs with a field ≥ 25) rebuilt every 28 days. Each week ≤ 3 starts
(50% each, ≤ 40 concurrent NPC projects): treatise/primer in best field, commentary on a shelved work,
or a regional chronicle at most every 90 days per region; 60% choose the Grand Library when in its region.
≤ 2 copy jobs per week, endangered works (< 3 copies or condition < 40) and works the library lacks first.
Deterministic (seeded by the world secret).

## Integration (applied in b28dccf; kept for reference)
* `world.js` tick, immediately after `institutionTick(w);checkpoint('institutionTick(w)');`:
  `knowledgeTick(w,secret);checkpoint('knowledgeTick(w,secret)');` plus
  `import {knowledgeTick} from './knowledge.js';`
* `server.js` POST switch: `case '/knowledge':reply=knowledgeAction(w,id,body,secret);break;`
  (`secret` and `reply` are existing server variables.)
* `server.js` GET, beside `/travel/preview`:
  `if(req.method==='GET'&&req.url.split('?')[0]==='/knowledge'){const q=new URL(req.url,'http://x').searchParams;try{const v=q.get('view');return json(res,200,v==='library'?libraryView(w,id,q.get('venue')??'grand-library'):v==='manuscript'?manuscriptView(w,id,q.get('id')??''):knowledgeView(w,id));}catch(e){return json(res,400,{error:e.message});}}`
* Optional snapshot field next to `institutions:institutionView(w,id)`: `knowledge:knowledgeView(w,id)`.
* Mentorship: call `teachKnowledge(w, mentorId, studentId, field)` from the mentorship lesson action.


# Age of Knowledge, part two: the Grand Library as a place and an institution

Modules: `knowledge.js` (extended), `library.js` (new), `knowledge-influence.js` (new), `library-ui.js` (new client
module). Tests: `tests/library.test.js`. Captures: `docs/screenshots/library/` (`scripts/library-shots.mjs`).

## Reliability classes
Every manuscript carries `reliability`, set once when it is written or deposited and never rewritten:

| Class | Comes from |
|---|---|
| `documented` | chronicles compiled from the public record; archival records deposited with `verified:true` from a witnessed, recorded or chronicled source |
| `recollection` | memoirs (form `memoir`); records deposited with `source:'memoir'` by a living adult witness |
| `disputed` | partisan accounts (form `account`); rumours, legends and claims deposited as records |
| `scholarly` | primers, treatises, compendia; commentaries and translations of learned works |

Commentaries and translations inherit their root's class; copies, restoration, donation and agreement between
accounts change nothing. A later verified record about the same subject is a separate documented record; the
rumour stays disputed beside it. `migrateKnowledge` assigns legacy works a class from form and root
(`chronicle` → documented, else scholarly) and never rewrites a class once set. `libraryPlaceIntegrity` asserts
the form/class invariants. Catalogues and the disputes view keep the classes in separate columns.

## New forms
* **Memoir** (20 days, history, literacy only, one per author every 180 days): the author's own life from the public
  chronicle (marriages, deaths of kin, coming of age, works written), redacted like chronicles. The author's consent
  covers only the author (a player who has not opted in to life news still appears in their own memoir); everyone
  else must be public; minors, protected heirs and concealed characters never appear, re-checked at view time.
  Rowan's memoir also recalls Rowan's civic journal (deeds at least 30 days old, never sums or current location).
* **Account** (10 days, history, literacy only): a partisan account of one public event in the author's region from
  the last year (`publicSubjects`) or of a public archival record. The claim comes from a closed vocabulary
  (`CLAIMS`), chosen deterministically from the author's standpoint (same sovereign as the event's region or not).
  One account per author per subject. NPCs write accounts (15% of starts) and, aged 55+, memoirs.
* **Record** (archival, never researched): created only by `depositRecord`.

## Deposit API (for heirloom chronicles, battles and deeds)
`depositRecord(w,{key,kind,subject:{type,id,name},verified,source,day?,region?,actors?,facts?,author?})` in
`knowledge.js` (re-exported by nothing else; import it from `./knowledge.js`).
* `key`: stable idempotency key (`/^[\w:.-]{1,120}$/`); a repeated key returns `{manuscript,reliability,duplicate:true}`.
* `kind`: `heirloom|battle|deed|lineage|possession|event`. `subject.name`: plain letters, digits and `' ,.()-`, ≤ 80.
* `verified:true` only with `source` `witnessed|record|chronicle` (else refused) → documented. `source:'memoir'` with a
  living adult `author` → recollection. `rumour|legend|claim` or unverified → disputed (`basis` keeps the source).
* `actors`: minors, protected heirs, concealed characters and players without life-news consent are dropped at
  deposit and again at view. `facts`: ≤ 8 camelCase keys with finite numbers or short plain strings.
* Limits: 20 deposits per day, 2,000 records in all. Records are public, held by the Grand Library as one autograph
  copy that ages like any other, are consulted (no knowledge gain), never count toward field levels, are never NPC
  copy or commentary targets.
* Reading back: `recordsAbout(w,viewer,type,id)` → `{documented,recollection,disputed}`;
  `disputesView(w,viewer,'<type>#<id>')` lays every record and account about one subject side by side.

## The Grand Library as a place (`library.js`)
* **Seat**: the library establishment in the Grand Library's region whose settlement (cities first) lies nearest the
  kingdom place's centre; stored in `w.knowledge.library.seat`, re-chosen only if the library moves region.
* **Interior** (`interiorMap('library', id, {grand:true})`, 30 × 14): reading room (cases, four tables), scriptorium
  (five desks and stools, ink chest), archive (ranks of cases, strongbox), with arches between. Resident scholars sit at
  the desks; the Keeper appears in the archive when in residence. Tapping a room opens its section of the panel.
* **GET `/library?place=<id>`**: rooms for the seat (`reading` works grouped by class, `scriptorium` scribes, copies in
  progress and prices, `archive` records by class, memoirs and disputed questions, `scholars` with their best fields),
  the viewer's summonses and reader privilege; other libraries return `{grand:false, note, seat}`.
  `?view=disputes&key=` and `?view=subjects` serve the side-by-side view and the account subject list.
* **POST `/library`** (`libraryAction`), all requiring physical presence at the seat (exploration location), free and
  not travelling:
  * `commission {copy, destination:'self'|'grand-library'}` — adults; 3 gold materials to the regional treasury and
    2 gold wage to a free resident scribe; one activity turn; the scribe's copy takes days.
  * `tutor {scholar, field}` — adults; 2 gold to the scholar; `teachKnowledge` rules (gap ≥ 10, once per field per day).
  * `answer {summons, answer:'accept'|'decline'}` (anywhere) and `present {summons, lend?}`.
  Reading, consulting and viewing never spend a turn and never move the clock.
* **Scholars** = adult members of the academy in its region. Each day up to 6 study the best shelved work above their
  level and the most learned teaches the least learned (≤ 3 lessons). Each week, scholars who learned or taught get 1
  gold from the library's treasury, never below a 20-gold reserve (`moveGold`, conserved).
* **Keeper's admissions**: Rowan admits up to 3 written applications a week (adult, in region, academy profession).

## Rowan, Keeper of the Grand Library
Weekly (day % 7 = 3), when free, adult, at home in the library's region, Rowan scores motives from Rowan's oath and
the library's state and acts on the strongest above 0.2 (small deterministic jitter):
`preserve` (endangered shelved works; commission a resident scribe from Rowan's purse, or copy personally),
`gather` (a templated letter through the household's correspondence to the holder of a public work the library
lacks; when answered, an NPC holder who trusts Rowan (≥ 40) or loves learning and can copy agrees to a courier copy
paid by Rowan), `memoir` (yearly), `chronicle` (every 180 days), `summon`, `recruit` (fewer than 4 resident scholars:
offer a post to a literate local NPC who accepts only from their own motives — love of learning, a learned
profession, or want — and takes up scholarship), `endow` (60 gold from Rowan's purse when the treasury is below 40).
Choices and motive scores are kept in `w.knowledge.library.rowan.choices`; deeds go to Rowan's household chronicle.
No player action directs Rowan: `/library` has no such action and the tests assert it is refused.

**Keeper's Summons**: at most 3 open, one per player per 60 days, to adult public players who hold a public work the
library lacks (`rare-work`) or have standing ≥ Respected (`scholar`); a notice is posted. Accept or decline (no
penalty); presenting oneself at the seat grants a 90-day reader's privilege (restricted Grand Library works open as
for patrons) and, if the treasury allows, a 5-gold stipend. With `lend:true` a rare work is lent for copying by a
resident scribe at Rowan's expense and returned when the copy is done (at most 20 days).

## Knowledge influence (`knowledge-influence.js`)
Single best source per domain, never summed; caps: profession +10% xp (wired into `professions.js#careerAction`
'work', with the fractional remainder carried on the profession record), agriculture ×1.04 food production,
governance +0.5 unrest relief per week, diplomacy +5 acceptance points, military +3 morale. All five are wired
(the last four on branch `overnight-ambitions`, tests in `tests/knowledge-wiring.test.js`):
* agriculture: `economy.js economicTick`, market food production × `agricultureYieldMultiplier(w,r.id)`. The regional
  granary harvest in `world.js` is not multiplied (left for a decision: it would be the larger effect).
* governance: `world.js applyLawRelief`, weekly, `governanceUnrestRelief(w,r.owner,r.id)` accumulated on
  `r.lawRelief` and applied in whole points (so at most 1 point per fortnight).
* diplomacy: `intrigue.js diplomaticChoice` (NPC acceptance of peace/alliance offers: proposer's
  `diplomacyBonus` added to the trust test) and `diplomacy.js` (Rowan's relief accord: Rowan's bonus added to the
  sovereign's trust test). Human sovereigns are never auto-decided, as before.
* military: `tactical/encounter.js engage`, the commander's own formation starts with
  `+commandMoraleBonus(w,commander)` morale (clamped 10..100). The pure engine is unchanged.

## Served-file versions bumped
`settlement-map.js` v=2→3 (in settlement-client.js), `settlement-client.js` v=33→34 (in integration-ui.js),
`integration-ui.js` v=0→1 (in mobile.html), `library-ui.js` v=1 (new; added to the server's client-module allowlist).
