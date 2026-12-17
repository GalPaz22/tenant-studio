// Carmella: shopper spellings of produce that missed direct matches — "תפוחי אדמה" (construct plural), "תפו״א"/"תפו"א"/"תפוא"
// (abbreviation) and "עגבנייה" (double yod) answer like "תפוח אדמה" / "עגבניה". Spelling aliases only; no product ids.
//   node scripts/carmella-produce-spellings.mjs                 validate; --edition <dir> writes profile.json + snapshot.json
//   node scripts/carmella-produce-spellings.mjs --apply         save revision + publish to carmella.semantix_module (backup)
import 'dotenv/config';
import {readFile,writeFile,copyFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {MongoClient} from 'mongodb';
import {createStore} from '../store.mjs';
import {hash} from '../core/catalog.mjs';
import {validateProfile} from '../model.mjs';
import {validateHooks} from '../core/tenant-hooks.mjs';
import {publishModule,readPublished,moduleEdition} from '../core/module-publish.mjs';
export const SPELLING={'תפוחי אדמה':'תפוח אדמה','תפו"א':'תפוח אדמה','תפו״א':'תפוח אדמה','תפוא':'תפוח אדמה','עגבנייה':'עגבניה'};
const root=resolve(new URL('../',import.meta.url).pathname),id='f9100ae3-1498-4d25-b3fe-68c6ea8a1767',file=resolve(root,'data',id+'.json');
const source=await readFile(file,'utf8'),p=JSON.parse(source),base=p.revisions.at(-1),profile=structuredClone(base.profile);
profile.queryAliases={...profile.queryAliases,...SPELLING};
validateProfile(profile);validateHooks(profile.hooks,profile.hookData);
console.log(JSON.stringify({base:base.number,queryAliases:Object.keys(profile.queryAliases).length}));
const at=process.argv.indexOf('--edition');
if(at>0){
 const dir=process.argv[at+1],e=moduleEdition({...p,revisions:[...p.revisions,{number:base.number+1,profile}]});
 await writeFile(resolve(dir,'profile.json'),JSON.stringify(e.profile));await writeFile(resolve(dir,'snapshot.json'),JSON.stringify(e.snapshot));
 console.log(JSON.stringify({edition:dir,revision:e.revision}));
}
if(process.argv.includes('--apply')){
 const c=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI);await c.connect();
 try{
  const live=await readPublished(p,'carmella',{client:c});assert.equal(live.revision,base.number,'live revision differs from local');
  assert.equal(await readFile(file,'utf8'),source,'Project changed');
  const backup=resolve(root,'data/backups',id+'.before-produce-spellings-r'+base.number+'-'+Date.now()+'.json');await copyFile(file,backup);
  const now=new Date().toISOString(),number=base.number+1;
  p.revisions.push({number,profile,createdAt:now,note:'איותים של ירקות: תפוחי אדמה, תפו״א, תפוא → תפוח אדמה; עגבנייה → עגבניה',changes:['queryAliases']});
  p.productCardsProfileHash=hash(profile);p.updatedAt=now;p.events??=[];p.events.push({at:now,text:'איותים: תפוחי אדמה / תפו״א / עגבנייה'});
  await createStore(resolve(root,'data')).save(p);
  const pub=await publishModule(p,'carmella',{client:c});
  console.log(JSON.stringify({saved:number,backup,published:{revision:pub.revision,digest:pub.digest,previous:pub.previous}}));
 }finally{await c.close();}
}
process.exit(0);
