// Mano Vino 09.12 (all-stores search sweep): "זינפנדל" missed the Zin/Primitivo wines (the same grape), "db" missed
// "די בי" (De Bortoli) and "nana" picked another winery's Chenin instead of "ננה". Saves a new local revision (backup first);
// publish with scripts/publish-manovino.mjs.
import {readFile,copyFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createStore} from '../store.mjs';
import {hash} from '../core/hash.mjs';
const root=resolve(new URL('../',import.meta.url).pathname),id='2b3f29d3-1caf-4193-a527-d7da17bbae85',file=resolve(root,'data',id+'.json');
export const ALIASES={'זינפנדל':'פרימיטיבו','zinfandel':'פרימיטיבו','db':'די בי','nana':'ננה'};
const p=JSON.parse(await readFile(file,'utf8')),base=p.revisions.at(-1),profile=structuredClone(base.profile);
profile.queryAliases={...profile.queryAliases,...ALIASES};
if(hash(profile)===hash(base.profile)){console.log('already applied');process.exit(0);}
if(!process.argv.includes('--apply')){console.log('rev',base.number,'aliases',profile.queryAliases,'dry run ok');process.exit(0);}
await copyFile(file,resolve(root,'data/backups',id+'.before-aliases-1209-r'+base.number+'-'+Date.now()+'.json'));
const at=new Date().toISOString(),number=base.number+1;
p.revisions.push({number,profile,createdAt:at,note:'כינויים: זינפנדל=פרימיטיבו, db=די בי, nana=ננה',changes:['queryAliases']});
p.productCardsProfileHash=hash(profile);p.mongoPolicyDirty=true;p.updatedAt=at;
(p.events??=[]).push({at,text:'חיפוש: זינפנדל מוצא פרימיטיבו, db מוצא די בי, nana מוצא ננה'});
await createStore(resolve(root,'data')).save(p);console.log('saved revision',number);
