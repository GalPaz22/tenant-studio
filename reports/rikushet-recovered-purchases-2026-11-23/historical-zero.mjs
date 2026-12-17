import 'dotenv/config';
import {MongoClient} from 'mongodb';
import {readFile,writeFile} from 'node:fs/promises';
const dir=new URL('./',import.meta.url),audit=JSON.parse(await readFile(new URL('audit.json',dir))),norm=v=>String(v||'').normalize('NFKC').trim().toLowerCase().replace(/\s+/g,' ');
const terms=new Set(audit.lines.filter(l=>l.arm==='semantix').map(l=>l.query));
const c=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI,{serverSelectionTimeoutMS:10000,retryWrites:false});
try{await c.connect();const db=c.db('rikushet'),names=(await db.listCollections({},{nameOnly:true}).toArray()).map(x=>x.name).filter(x=>/zero/i.test(x));const sources=[];
for(const name of names){const sample=await db.collection(name).findOne({},{projection:{}});const fields=Object.keys(sample||{});const rows=await db.collection(name).find({},{projection:{_id:0,query:1,hits:1,recovered_count:1,first_seen:1,last_seen:1,timestamp:1,source:1,ab_tests:1},maxTimeMS:20000}).limit(30001).toArray();if(rows.length>30000)throw Error('truncated');sources.push({collection:name,fields,rows:rows.length,matching:rows.filter(r=>terms.has(norm(r.query))).map(r=>({...r,query:norm(r.query)}))});}
const out={at:new Date().toISOString(),sources,note:'Aggregate zero-search records may span outside the cohort and do not establish same-visit failure or immutable historical state. Native query logs have no explicit native-zero field.'};await writeFile(new URL('historical-zero.json',dir),JSON.stringify(out,null,2));console.log(JSON.stringify(out,null,2));}finally{await c.close()}
