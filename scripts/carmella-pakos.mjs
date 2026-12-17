// Carmella: "פקוס" (a small Arab cucumber) shows the small cucumbers first — baby, Baladi, mini, cornichon — also when
// every פקוס is sold out and the answer is its department. A ranking rule for this query only; no product ids.
//   node scripts/carmella-pakos.mjs --apply    save a new revision in the local studio project (backup in data/backups)
import 'dotenv/config';
import {readFile,copyFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {createStore} from '../store.mjs';
import {hash} from '../core/catalog.mjs';
import {validateProfile} from '../model.mjs';
const root=resolve(new URL('../',import.meta.url).pathname),id='f9100ae3-1498-4d25-b3fe-68c6ea8a1767',file=resolve(root,'data',id+'.json');
const RULE={id:'rank-pakos_small_cucumbers_first',name:'pakos_small_cucumbers_first',action:'boost',field:'title',values:['מלפפון בייבי','מלפפון בלאדי','מלפפון מיני','מלפפונים מיני','קורנישון','פקוס'],terms:['פקוס'],match:'any',weight:5};
const source=await readFile(file,'utf8'),p=JSON.parse(source),base=p.revisions.at(-1),profile=structuredClone(base.profile);
profile.rankingRules=[...profile.rankingRules.filter(r=>r.name!==RULE.name),RULE];validateProfile(profile);
console.log(JSON.stringify({base:base.number,rules:profile.rankingRules.length}));
if(process.argv.includes('--apply')){
 assert.equal(await readFile(file,'utf8'),source,'Project changed');
 const backup=resolve(root,'data/backups',id+'.before-pakos-r'+base.number+'-'+Date.now()+'.json');await copyFile(file,backup);
 const at=new Date().toISOString(),number=base.number+1;
 p.revisions.push({number,profile,createdAt:at,note:'"פקוס": מלפפונים קטנים (בייבי, בלאדי, מיני, קורנישון) קודם, גם כשהפקוס אזל',changes:['rankingRules']});
 p.productCardsProfileHash=hash(profile);p.updatedAt=at;p.events??=[];p.events.push({at,text:'כלל דירוג: "פקוס" מציג קודם מלפפונים קטנים'});
 await createStore(resolve(root,'data')).save(p);console.log(JSON.stringify({saved:number,backup}));
}
process.exit(0);
