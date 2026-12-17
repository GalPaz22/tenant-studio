import 'dotenv/config';
import {readFile,copyFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {refreshLiveFields} from './existing-client.mjs';
import {createStore} from './store.mjs';
const id='2b3f29d3-1caf-4193-a527-d7da17bbae85',file=resolve('data',id+'.json');
const p=JSON.parse(await readFile(file,'utf8'));
const before=new Set(p.catalog.products.map(x=>String(x.id)));
const r=await refreshLiveFields(p);console.log(r);
const added=p.catalog.products.filter(x=>!before.has(String(x.id)));
console.log('added shown',added.filter(x=>!x.hidden).length,'added hidden',added.filter(x=>x.hidden).length);
console.log(added.filter(x=>!x.hidden).slice(0,8).map(x=>[x.id,x.name,x.stockStatus,x.price,x.tags]));
const card=p.productCards.find(c=>String(c.id)==='141458');console.log(JSON.stringify(card).slice(0,700));
if(process.argv.includes('--apply')){await copyFile(file,resolve('data/backups',id+'.before-live-sync-'+Date.now()+'.json'));p.updatedAt=new Date().toISOString();await createStore(resolve('data')).save(p);console.log('saved');}
