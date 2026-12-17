import 'dotenv/config';import {readFile,copyFile} from 'node:fs/promises';import assert from 'node:assert/strict';import {MongoClient} from 'mongodb';
import {publishModule,readPublished} from './core/module-publish.mjs';import {createStore} from './store.mjs';import {hash} from './core/hash.mjs';
import {createHookRunner} from './core/tenant-hooks.mjs';import {patch} from './.tmp-bt-nf.mjs';
const id='b553bbf7-58f9-4412-b0d9-9a11fad0697b',file='data/'+id+'.json';
const source=await readFile(file,'utf8'),p=JSON.parse(source),base=p.revisions.at(-1);assert.equal(base.number,26);
const profile=structuredClone(base.profile);profile.hooks.rerank={...profile.hooks.rerank,code:patch(profile.hooks.rerank.code),note:profile.hooks.rerank.note+'; חיפוש של כמה מילים (לא צבע): מוצרים שכל המילים בשמם קודמים',updatedAt:new Date().toISOString()};
const h=createHookRunner(profile.hooks,profile.hookData,{tenant:id});const t=await h.rerank([{id:'a',title:'לק ג\'ל 1',categories:['צבעים']},{id:'b',title:'tres jolie - nail fresh (נייל פרש)',categories:[]}],'nail fresh');h.close();
console.log('hook check',JSON.stringify(t));assert.equal(String(t[0].id??t[0]),'b');
const c=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI,{serverSelectionTimeoutMS:10000});
try{await c.connect();const head=await readPublished(p,'tenant-b553bbf7',{client:c});console.log('head',head.revision,head.publishedAt);assert.equal(head.revision,26);
 assert.equal(hash(await readFile(file,'utf8')),hash(source),'Project changed');
 await copyFile(file,'data/backups/'+id+'.before-titlefirst-r26-'+Date.now()+'.json');
 const at=new Date().toISOString();
 p.revisions.push({number:27,profile,createdAt:at,note:'שם המוצר קודם: חיפוש של כמה מילים (nail fresh) מקדים מוצרים שכל המילים בשמם, לפני לקים שמזכירים אותן בתיאור',changes:['hooks']});
 p.productCardsProfileHash=hash(profile);p.mongoPolicyDirty=true;p.updatedAt=at;(p.events??=[]).push({at,text:'חיפוש: מוצרים ששמם מכיל את כל מילות החיפוש קודמים (nail fresh)'});
 await createStore('data').save(p);
 const pub=await publishModule(p,'tenant-b553bbf7',{client:c});const after=await readPublished(p,'tenant-b553bbf7',{client:c});console.log('published',after.revision,after.digest,after.publishedAt);
}finally{await c.close();}
