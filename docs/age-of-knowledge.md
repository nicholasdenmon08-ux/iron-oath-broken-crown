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
| Server routes, world tick call, client UI | **Not integrated** — exact lines below; not deployed, not live-verified |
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

## Integration (not yet applied — owned by the integrator)
* `world.js` tick, immediately after `institutionTick(w);checkpoint('institutionTick(w)');`:
  `knowledgeTick(w,secret);checkpoint('knowledgeTick(w,secret)');` plus
  `import {knowledgeTick} from './knowledge.js';`
* `server.js` POST switch: `case '/knowledge':reply=knowledgeAction(w,id,body,secret);break;`
  (`secret` and `reply` are existing server variables.)
* `server.js` GET, beside `/travel/preview`:
  `if(req.method==='GET'&&req.url.split('?')[0]==='/knowledge'){const q=new URL(req.url,'http://x').searchParams;try{const v=q.get('view');return json(res,200,v==='library'?libraryView(w,id,q.get('venue')??'grand-library'):v==='manuscript'?manuscriptView(w,id,q.get('id')??''):knowledgeView(w,id));}catch(e){return json(res,400,{error:e.message});}}`
* Optional snapshot field next to `institutions:institutionView(w,id)`: `knowledge:knowledgeView(w,id)`.
* Mentorship: call `teachKnowledge(w, mentorId, studentId, field)` from the mentorship lesson action.
