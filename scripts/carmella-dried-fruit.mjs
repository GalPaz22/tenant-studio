// Carmella: "פירות יבשים" finds every dried fruit. Saves a new revision in the local studio project only; nothing is
// published (publish from the studio, with the user's OK).
//   node scripts/carmella-dried-fruit.mjs            compare before/after, write nothing
//   node scripts/carmella-dried-fruit.mjs --apply    also save the revision (backup in data/backups)
// The group itself lives in scripts/catalog-growth-policy.mjs (policies.carmella), with no product ids: the store's
// dried-fruit department plus dried fruit by title. Two ranking rules for these queries only put the department's
// fruit first and its nuts, almonds and coconut last.
import 'dotenv/config';
import {readFile,copyFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {createStore} from '../store.mjs';
import {createDraftRuntime} from '../runtime.mjs';
import {createHookRunner,validateHooks} from '../core/tenant-hooks.mjs';
import {buildSearchIndex} from '../core/search-index.mjs';
import {hash} from '../core/catalog.mjs';
import {validateProfile} from '../model.mjs';
import {policies} from './catalog-growth-policy.mjs';

const root=resolve(new URL('../',import.meta.url).pathname),id='f9100ae3-1498-4d25-b3fe-68c6ea8a1767',file=resolve(root,'data',id+'.json');
const TAG='קבוצת חיפוש: פירות יבשים',TERMS=['פירות יבשים','פירות מיובשים','פרי יבש','פרי מיובש'];
const RULES=[
 {id:'rank-dried_fruit_department_first',name:'dried_fruit_department_first',action:'boost',field:'categories',values:['פירות יבשים'],terms:TERMS,match:'any',weight:2},
 {id:'rank-dried_fruit_nuts_last',name:'dried_fruit_nuts_last',action:'bury',field:'title',values:['אגוז מלך','אגוזי','שקדים','שבבי שקדים','ערמונים','קוקוס','קשיו'],terms:TERMS,match:'any',weight:5},
];
const NEIGHBOURS=['תמרים','תמר מג\'הול','צימוקים','משמש מיובש','מנגו מיובש','חמוציות','אגוזים','אגוזי מלך','שקדים','קוקוס','פירות','בננה','תפוח','עגבניות מיובשות','פטריות מיובשות','חטיפים','תבלינים'];

const source=await readFile(file,'utf8'),p=JSON.parse(source),base=p.revisions.at(-1);
const profile=structuredClone(base.profile),rule=policies.carmella.find(r=>r.tag===TAG);
assert.ok(rule,'group missing in catalog-growth-policy.mjs');
profile.hookData={...profile.hookData,catalogGrowthRules:structuredClone(policies.carmella)};
profile.tagDefinitions={...profile.tagDefinitions,[TAG]:{definition:rule.definition,queryAliases:rule.aliases}};
profile.rankingRules=[...profile.rankingRules.filter(r=>!RULES.some(x=>x.name===r.name)),...RULES];
validateProfile(profile);validateHooks(profile.hooks,profile.hookData);

async function prepare(prof,number){
 const hooks=createHookRunner(prof.hooks,prof.hookData,{tenant:id}),cards=await hooks.transformProducts(p.productCards);hooks.close();
 const runtime=createDraftRuntime({...p,productCards:cards,productCardsProfileHash:hash(prof)},{number,profile:prof});
 return {cards,async search(query){let r=await runtime.search({query,limit:48});const m=[...(r.matches||[])];for(let i=0;r.nextCursor&&i<5;i++){r=await runtime.search({cursor:r.nextCursor,limit:48});m.push(...(r.matches||[]));}return m;}};
}
const before=await prepare(base.profile,base.number),after=await prepare(profile,base.number+1);
const dept=after.cards.filter(c=>!c.hidden&&(c.categories||[]).includes('פירות יבשים')).map(c=>c.id);
for(const q of TERMS){
 const b=await before.search(q),a=await after.search(q),got=new Set(a.map(x=>x.id));
 const missing=dept.filter(x=>!got.has(x)),foreign=a.filter(x=>!(x.tags||[]).includes(TAG));
 console.log(JSON.stringify({query:q,before:b.length,after:a.length,departmentMissing:missing.length,outsideGroup:foreign.length,top:a.slice(0,5).map(x=>x.title)}));
 assert.equal(missing.length,0,q+': department products missing');assert.equal(foreign.length,0,q+': products outside the group');
}
let changed=0;
for(const q of NEIGHBOURS){const b=(await before.search(q)).map(x=>x.id),a=(await after.search(q)).map(x=>x.id);const same=b.length===a.length&&b.every((x,i)=>x===a[i]);if(!same)changed++;console.log(JSON.stringify({query:q,same,before:b.length,after:a.length,top10Same:b.slice(0,10).join()===a.slice(0,10).join()}));}
console.log(JSON.stringify({neighboursChanged:changed,of:NEIGHBOURS.length}));

if(process.argv.includes('--apply')){
 assert.equal(hash(await readFile(file,'utf8')),hash(source),'Project changed');
 const backup=resolve(root,'data/backups',id+'.before-dried-fruit-r'+base.number+'-'+Date.now()+'.json');await copyFile(file,backup);
 const at=new Date().toISOString(),number=base.number+1;
 p.revisions.push({number,profile,createdAt:at,note:'"פירות יבשים" מוצא את כל מחלקת הפירות היבשים ופירות מיובשים לפי שם (רצועות פרי, חטיפי פרי מיובש); אגוזים ושקדים בסוף; ללא מזהי מוצרים',changes:['hookData','tagDefinitions','rankingRules']});
 p.productCards=after.cards;p.productCardsProfileHash=hash(profile);p.searchIndex=buildSearchIndex(after.cards,'studio-'+number);p.mongoPolicyDirty=true;p.updatedAt=at;
 p.events??=[];p.events.push({at,text:'קבוצת חיפוש "פירות יבשים": כל מחלקת הפירות היבשים ופירות מיובשים לפי שם; אגוזים בסוף'});
 await createStore(resolve(root,'data')).save(p);
 console.log(JSON.stringify({saved:number,backup}));
}
process.exit(0);
