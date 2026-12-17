import 'dotenv/config';
import {readFile,writeFile,mkdir,copyFile} from 'node:fs/promises';import {resolve} from 'node:path';import assert from 'node:assert/strict';import {MongoClient} from 'mongodb';
import {buildSearchIndex,createIndexRetriever} from '../core/search-index.mjs';import {hash} from '../core/hash.mjs';import {sellable} from '../core/core.mjs';
import {publishModule,readPublished} from '../core/module-publish.mjs';import {createStore} from '../store.mjs';
const root=resolve(new URL('../',import.meta.url).pathname),id='eeaf130e-06b6-4600-93de-d288ecf6848d',file=resolve(root,'data',id+'.json');
export const satelliteTerms=['מכשיר לוויני','מכשיר לווייני','טלפון לוויני','טלפון לווייני','מכשיר לוויין','טלפון לוויין','מכשיר קשר לוויני','מכשיר תקשורת לוויני','מכשיר סוס לוויני'];
export function withSatellite(profile,ids){
 const rules=satelliteTerms.map(term=>({id:'alias-sat-'+hash(term).slice(0,12),term,productIds:ids,mode:'only'}));
 const kept=(profile.scopedAliases||[]).filter(r=>!satelliteTerms.includes(r.term));
 return {...profile,scopedAliases:[...kept,...rules]};
}
const source=await readFile(file,'utf8'),p=JSON.parse(source),base=p.revisions.at(-1);
// Standalone inReach devices: category "Inreach", visible on the store; sold-out ones stay (outOfStock: show).
const devices=p.productCards.filter(c=>(c.categories||[]).includes('Inreach')&&!c.hidden);
const ids=devices.map(c=>String(c.id));console.log('devices',devices.map(c=>[c.id,c.title,c.stockStatus]));assert.ok(ids.length>=4);
const profile=withSatellite(base.profile,ids);
const index=buildSearchIndex(p.productCards,'garmin-satellite'),retrieve=createIndexRetriever(p.productCards,profile,index),old=createIndexRetriever(p.productCards,base.profile,buildSearchIndex(p.productCards,'garmin-old'));
const checks=[];for(const q of ['מכשיר לוויני','טלפון לוויני','טלפון לווייני','מכשיר לווייני']){
 const a=retrieve(q).matches.map(x=>x.id),b=old(q).matches.map(x=>x.id);checks.push({q,before:b.length,after:a.length,top:a.slice(0,6)});
 assert.ok(a.length&&a.every(x=>ids.includes(String(x))||q==='inreach'),q);
 const byId=new Map(p.productCards.map(c=>[c.id,c]));assert.ok(a.slice(0,4).every(x=>sellable(byId.get(x),profile)));}
console.log(JSON.stringify(checks,null,1));
if(process.argv.includes('--apply')){
 const c=new MongoClient(process.env.MONGODB_URI);await c.connect();
 try{assert.equal(hash(await readFile(file,'utf8')),hash(source));
  const backup=resolve(root,'data/backups',id+'.before-satellite-r'+base.number+'-'+Date.now()+'.json');await copyFile(file,backup);
  const at=new Date().toISOString(),number=base.number+1;
  p.revisions.push({number,profile,createdAt:at,note:'מכשיר/טלפון לוויני מציג את מכשירי inReach גם כשאינם במלאי',changes:['scopedAliases']});
  p.productCardsProfileHash=hash(profile);p.searchIndex=index;p.mongoPolicyDirty=true;p.updatedAt=at;
  p.events.push({at,text:'חיפושי "מכשיר לוויני" / "טלפון לוויני" מציגים את מכשירי inReach, כולל כשאינם במלאי'});
  await createStore(resolve(root,'data')).save(p);
  const pub=await publishModule(p,'garmin',{client:c});console.log(JSON.stringify({published:pub,backup,number}));
 }finally{await c.close();}
}
