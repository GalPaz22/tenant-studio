// Rev 15: more פילקר spellings → פיקלר (plural, doubled ר, the typed prefix פילק). Saves and publishes yashas-wood.
import 'dotenv/config';import {readFile,copyFile} from 'node:fs/promises';import assert from 'node:assert/strict';import {MongoClient} from 'mongodb';
import {publishModule,readPublished} from '../core/module-publish.mjs';import {createStore} from '../store.mjs';import {hash} from '../core/hash.mjs';
process.chdir('/Users/galpaz/Desktop/tenant-studio');
const id='3f506890-504c-4878-93e8-6d832c4b3fb4',file='data/'+id+'.json';
const source=await readFile(file,'utf8'),p=JSON.parse(source),base=p.revisions.at(-1);assert.equal(base.number,14);
const profile=structuredClone(base.profile);
const al={'פילקרים':'פיקלר','פילקרר':'פיקלר','פילק':'פיקלר'};
profile.queryAliases={...profile.queryAliases,...al};profile.hookData={...profile.hookData,typedAliases:{...profile.hookData.typedAliases,...al}};
const c=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI,{serverSelectionTimeoutMS:10000});
try{await c.connect();const head=await readPublished(p,'yashas-wood',{client:c});console.log('head',head.revision,head.publishedAt);assert.equal(head.revision,14);
 assert.equal(hash(await readFile(file,'utf8')),hash(source),'Project changed');
 await copyFile(file,'data/backups/'+id+'-before-rev15-2026-12-17.json');
 const at=new Date().toISOString();
 p.revisions.push({number:15,profile,createdAt:at,note:'פילקרים / פילקרר / פילק → פיקלר',changes:['aliases']});
 p.productCardsProfileHash=hash(profile);p.mongoPolicyDirty=true;p.updatedAt=at;(p.events??=[]).push({at,text:'גרסה 15: פילקרים, פילקרר, פילק → פיקלר'});
 await createStore('data').save(p);
 await publishModule(p,'yashas-wood',{client:c});const after=await readPublished(p,'yashas-wood',{client:c});console.log('published',after.revision,after.digest,after.publishedAt);
}finally{await c.close();}
process.exit(0);
