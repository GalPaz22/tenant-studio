// Carmella: "always results" also when there are only a few (engine: catalogSearchRules.minResults). A short list keeps its
// products first and is filled to 6+ with labelled alternatives — the found products' department, then the closest.
// Inert until the dashboard-server engine with minResults (branch fix/carmella-few-results) is deployed.
//   node scripts/carmella-min-results.mjs            validate only
//   node scripts/carmella-min-results.mjs --apply    save revision + publish to carmella.semantix_module (backup in data/backups)
import 'dotenv/config';
import {readFile,copyFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {MongoClient} from 'mongodb';
import {createStore} from '../store.mjs';
import {hash} from '../core/catalog.mjs';
import {validateProfile} from '../model.mjs';
import {validateHooks} from '../core/tenant-hooks.mjs';
import {publishModule,readPublished} from '../core/module-publish.mjs';
const root=resolve(new URL('../',import.meta.url).pathname),id='f9100ae3-1498-4d25-b3fe-68c6ea8a1767',file=resolve(root,'data',id+'.json');
const source=await readFile(file,'utf8'),p=JSON.parse(source),base=p.revisions.at(-1),profile=structuredClone(base.profile);
profile.hookData.catalogSearchRules={...profile.hookData.catalogSearchRules,minResults:6};
validateProfile(profile);validateHooks(profile.hooks,profile.hookData);
console.log(JSON.stringify({base:base.number,minResults:profile.hookData.catalogSearchRules.minResults}));
if(process.argv.includes('--apply')){
 const c=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI);await c.connect();
 try{
  const live=await readPublished(p,'carmella',{client:c});assert.equal(live.revision,base.number,'live revision differs from local');
  assert.equal(await readFile(file,'utf8'),source,'Project changed');
  const backup=resolve(root,'data/backups',id+'.before-min-results-r'+base.number+'-'+Date.now()+'.json');await copyFile(file,backup);
  const at=new Date().toISOString(),number=base.number+1;
  p.revisions.push({number,profile,createdAt:at,note:'תמיד תוצאות: כשנמצאו מעט מוצרים, משלימים ל־6 לפחות בחלופות מסומנות (מאותה מחלקה, ואז הקרובים)',changes:['hookData']});
  p.productCardsProfileHash=hash(profile);p.updatedAt=at;p.events??=[];p.events.push({at,text:'תמיד תוצאות גם כשנמצאו מעט: השלמה ל־6 בחלופות'});
  await createStore(resolve(root,'data')).save(p);
  const pub=await publishModule(p,'carmella',{client:c});
  console.log(JSON.stringify({saved:number,backup,published:{revision:pub.revision,digest:pub.digest,previous:pub.previous}}));
 }finally{await c.close();}
}
process.exit(0);
