// Yasha 09.12: 734 of ~815 weekly searches went through the model (p50 2.6 s). Replay of the 160 most-searched phrases
// with pipeline.lexicalFirst: clicked products' positions unchanged (top-8 click weight 1788 → 1778, 4 phrases ±, only
// "ביזי" loses busyboards), model calls 17 → 4. Builds on local rev 12 (unpublished מיזרון aliases + מיטה וחצי).
// --apply saves a revision and publishes.
import 'dotenv/config';
import {readFile,copyFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {MongoClient} from 'mongodb';
import {createStore} from '../store.mjs';
import {publishModule,readPublished} from '../core/module-publish.mjs';
import {hash} from '../core/hash.mjs';
const root=resolve(new URL('../',import.meta.url).pathname),id='3f506890-504c-4878-93e8-6d832c4b3fb4',file=resolve(root,'data',id+'.json');
const source=await readFile(file,'utf8'),p=JSON.parse(source),base=p.revisions.at(-1),profile=structuredClone(base.profile);
profile.pipeline={...profile.pipeline,lexicalFirst:true};
console.log('rev',base.number,'pipeline',JSON.stringify(profile.pipeline));
if(!process.argv.includes('--apply')){console.log('dry run ok');process.exit(0);}
const c=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI,{serverSelectionTimeoutMS:10000});
try{await c.connect();const head=await readPublished(p,'yashas-wood',{client:c});console.log('head',head.digest,head.revision);
 assert.ok([base.number,base.number-1].includes(head.revision),'unexpected published revision');
 assert.equal(hash(await readFile(file,'utf8')),hash(source),'Project changed');
 const backup=resolve(root,'data/backups',id+'.before-lexical-first-r'+base.number+'-'+Date.now()+'.json');await copyFile(file,backup);
 const at=new Date().toISOString(),number=base.number+1;
 p.revisions.push({number,profile,createdAt:at,note:'חיפוש טקסט קודם (lexicalFirst): המודל רק כשהאינדקס לא מוצא',changes:['pipeline']});
 p.productCardsProfileHash=hash(profile);p.mongoPolicyDirty=true;p.updatedAt=at;
 (p.events??=[]).push({at,text:'חיפוש: תוצאות מיידיות מהאינדקס, המודל רק כשאין התאמה'});
 await createStore(resolve(root,'data')).save(p);
 const pub=await publishModule(p,'yashas-wood',{client:c});console.log(JSON.stringify({pub,backup,number}));
}finally{await c.close();}
