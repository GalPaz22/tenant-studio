// Mano Vino: search shows active sold-out wines after the in-stock ones (pipeline.outOfStock "last").
// Hidden rows (retired, removed from the site, duplicates) stay out under every policy.
// Saves a new local revision (backup first). Publishing the module is a separate step.
import {readFile,copyFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createStore} from '../store.mjs';
import {hash} from '../core/hash.mjs';
const root=resolve(new URL('../',import.meta.url).pathname),id='2b3f29d3-1caf-4193-a527-d7da17bbae85',file=resolve(root,'data',id+'.json');
const p=JSON.parse(await readFile(file,'utf8')),base=p.revisions.at(-1);
if(base.profile.pipeline?.outOfStock==='last'){console.log('already applied');process.exit(0);}
const profile={...base.profile,pipeline:{...base.profile.pipeline,outOfStock:'last'}};
await copyFile(file,resolve(root,'data/backups',id+'.before-soldout-r'+base.number+'-'+Date.now()+'.json'));
const at=new Date().toISOString(),number=base.number+1;
p.revisions.push({number,profile,createdAt:at,note:'מוצרים פעילים שאזלו מהמלאי מוצגים בחיפוש אחרי המוצרים שבמלאי',changes:['pipeline']});
p.productCardsProfileHash=hash(profile);p.updatedAt=at;
(p.events??=[]).push({at,text:'חיפוש מציג גם יינות פעילים שאזלו מהמלאי, אחרי היינות שבמלאי (שם מדויק ראשון)'});
await createStore(resolve(root,'data')).save(p);console.log('saved revision',number);
