// Carmella: keep each product's WooCommerce name next to the storefront name (title_txt, set by carmella-site-names.mjs).
// The store's own search reads the Woo name, so shoppers find "ליים פרסי טרי" by "ליים" although the page shows
// "לימון פרסי טרי". Cards whose Woo name adds words get specifications.wooName; the hooks (rev 28) index and match it.
//   node scripts/carmella-woo-names.mjs            count only
//   node scripts/carmella-woo-names.mjs --write    write the local project (backup first); publish with carmella-client-report.mjs --apply
import 'dotenv/config';
import {readFile,copyFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {MongoClient} from 'mongodb';
import {createStore} from '../store.mjs';
import {normalize} from '../core/core.mjs';

const root=resolve(new URL('../',import.meta.url).pathname),id='f9100ae3-1498-4d25-b3fe-68c6ea8a1767',file=resolve(root,'data',id+'.json');
const p=JSON.parse(await readFile(file,'utf8')),units=new Set(['גרם','גר','גרמים','מל','ליטר','יח','יחידות','יחידה','קג','קילו','מארז','ממ','סמ','מטר']),
 words=s=>normalize(String(s||'')).replace(/[^\p{L}\s]/gu,' ').split(' ').filter(w=>w.length>1&&!units.has(w));
const c=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI);await c.connect();const names=new Map();
try{for await(const r of c.db('carmella').collection('products').find({},{projection:{id:1,name:1}}))if(r.name)names.set(String(r.id),String(r.name).replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim());}finally{await c.close();}
let added=0,cleared=0;const sample=[];
for(const card of p.productCards){const name=names.get(String(card.id).split(':').pop()),have=new Set(words(card.title));
 const extra=name&&words(name).some(w=>!have.has(w));
 if(extra){if(card.specifications?.wooName!==name){card.specifications={...card.specifications,wooName:name};added++;if(sample.length<5)sample.push([card.title,name]);}}
 else if(card.specifications?.wooName){delete card.specifications.wooName;cleared++;}}
console.log(JSON.stringify({cards:p.productCards.length,added,cleared,sample}));
if(process.argv.includes('--write')&&(added||cleared)){const backup=resolve(root,'data/backups',id+'.before-woo-names-'+Date.now()+'.json');await copyFile(file,backup);
 p.updatedAt=new Date().toISOString();await createStore(resolve(root,'data')).save(p);console.log(JSON.stringify({written:true,backup}));}
process.exit(0);
