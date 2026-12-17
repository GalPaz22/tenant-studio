// Carmella go-live (30.11): weak answers found on staging — "במבה" gave fruit strips (peanut snacks exist), "פרחים" gave
// edible flowers and veg trays (58 ornamental flowers exist), "אגוזי מלך" gave walnut oil and grapes before walnuts,
// "דבש" gave melon/papaya before honey. Category/title rules and vocabulary only; no product ids.
//   node scripts/carmella-golive-rules.mjs            compare revision N with the candidate locally
//   node scripts/carmella-golive-rules.mjs --apply    save the candidate as a new revision (backup in data/backups)
import 'dotenv/config';
import {readFile,copyFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {createStore} from '../store.mjs';
import {createDraftRuntime} from '../runtime.mjs';
import {createHookRunner,validateHooks} from '../core/tenant-hooks.mjs';
import {hash} from '../core/catalog.mjs';
import {validateProfile} from '../model.mjs';
const root=resolve(new URL('../',import.meta.url).pathname),id='f9100ae3-1498-4d25-b3fe-68c6ea8a1767',file=resolve(root,'data',id+'.json');
export const RULES=[
 {id:'rank-flowers_ornamental_first',name:'flowers_ornamental_first',action:'boost',field:'categories',values:['פרחי נוי','פרחים וצמחים'],terms:['פרחים','זר פרחים','זר','פרח'],match:'any',weight:15},
 {id:'rank-edible_flowers_when_asked',name:'edible_flowers_when_asked',action:'boost',field:'categories',values:['פרחי מאכל'],terms:['פרחי מאכל','פרח מאכל','פרחים למאכל'],match:'any',weight:30},
 {id:'rank-walnuts_nuts_first',name:'walnuts_nuts_first',action:'boost',field:'categories',values:['פיצוחים ופירות יבשים','פיצוחים ואגוזים','פירות יבשים'],terms:['אגוזי מלך','אגוז מלך'],match:'any',weight:15},
 {id:'rank-walnuts_oil_last',name:'walnuts_oil_last',action:'bury',field:'title',values:['שמן'],terms:['אגוזי מלך','אגוז מלך'],match:'any',weight:15},
 {id:'rank-honey_department_first',name:'honey_department_first',action:'boost',field:'categories',values:['דבש, סילאן ומייפל'],terms:['דבש'],match:'any',weight:15},
];
export const SEMANTIC={};
export const SPELLING={'במבה':'חטיף בוטנים','אגוזי מלך':'אגוז מלך'};
export const QUERIES=['במבה','פרחים','זר פרחים','אגוזי מלך','אגוז מלך','דבש','קמח ללג','עוגיות ללג','חסה יפנית','מחית קארי','משחת קארי','דבש אבוקדו'];
export const NEIGHBOURS=['שמן אגוזי מלך','במבה נוגט','חטיף בוטנים','בוטנים','חמאת בוטנים','פרחי מאכל','אגוזים','שמן אגוזי מלך','סילאן','מלון','פירות יבשים','בישבש','פקוס','שמן זית','עגבניות','שוקולד מריר','חטיפים'];
const source=await readFile(file,'utf8'),p=JSON.parse(source),base=p.revisions.at(-1);
const profile=structuredClone(base.profile);
profile.rankingRules=[...profile.rankingRules.filter(r=>!RULES.some(x=>x.name===r.name)),...RULES];
profile.semanticAliases={...profile.semanticAliases,...SEMANTIC};
profile.queryAliases={...profile.queryAliases,...SPELLING};
validateProfile(profile);validateHooks(profile.hooks,profile.hookData);
async function prepare(prof,number){
 const hooks=createHookRunner(prof.hooks,prof.hookData,{tenant:id}),cards=await hooks.transformProducts(p.productCards);hooks.close();
 const runtime=createDraftRuntime({...p,productCards:cards,productCardsProfileHash:hash(prof)},{number,profile:prof});
 return async q=>{const r=await runtime.search({query:q,limit:24});return {n:r.total??r.matches.length,alt:!!r.metadata?.closestFallback||r.matches.some(m=>m.matchQuality==='alternative'),top:r.matches.filter(m=>!m.hidden).map(m=>m.title)};};
}
const only=process.argv.includes('--after-only');
const before=only?null:await prepare(base.profile,base.number),after=await prepare(profile,base.number+1);
const show=(t)=>t.slice(0,6).map(s=>s.slice(0,26)).join(' · ');
for(const q of [...QUERIES,...(process.argv.includes('--all')?NEIGHBOURS:[])]){
 const a=await after(q);if(before){const b=await before(q);console.log(`== ${q}\n  r${base.number} n=${b.n}${b.alt?' alt':''}: ${show(b.top)}\n  new n=${a.n}${a.alt?' alt':''}: ${show(a.top)}`);}else console.log(`== ${q} n=${a.n}${a.alt?' alt':''}: ${show(a.top)}`);
}
if(process.argv.includes('--apply')){
 assert.equal(await readFile(file,'utf8'),source,'Project changed');
 const backup=resolve(root,'data/backups',id+'.before-golive-r'+base.number+'-'+Date.now()+'.json');await copyFile(file,backup);
 const at=new Date().toISOString(),number=base.number+1;
 p.revisions.push({number,profile,createdAt:at,note:'עלייה לאוויר: במבה, פרחים, אגוזי מלך, דבש',changes:['rankingRules','queryAliases']});
 p.productCardsProfileHash=hash(profile);p.updatedAt=at;p.events??=[];p.events.push({at,text:'כללי חיפוש לעלייה לאוויר: במבה, פרחים, אגוזי מלך, דבש'});
 await createStore(resolve(root,'data')).save(p);console.log(JSON.stringify({saved:number,backup}));
}
process.exit(0);
