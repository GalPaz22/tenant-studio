// Rev 9: rerank treats the construct form (מראה→מראת/מראות, כורסה→כורסת) as a title hit. Saved only, not published.
process.chdir('/Users/galpaz/Desktop/tenant-studio');await import('/Users/galpaz/Desktop/tenant-studio/node_modules/dotenv/config.js');
const R='/Users/galpaz/Desktop/tenant-studio/';const {createStore}=await import(R+'store.mjs');const fs=await import('node:fs');
const store=createStore(R+'data'),id='3f506890-504c-4878-93e8-6d832c4b3fb4';const p=await store.read(id);
const last=p.revisions.at(-1);if(last.number!==9)throw Error('expected rev 9, got '+last.number);
fs.writeFileSync(R+'data/backups/'+id+'-before-rev10-2026-11-25b.json',JSON.stringify(p));
const profile=structuredClone(last.profile);const at=new Date().toISOString();
profile.hooks.rerank={...profile.hooks.rerank,code:fs.readFileSync(R+'output/yasha-rev10-code.txt','utf8'),updatedAt:at};
p.revisions.push({number:10,profile,note:'rerank: מוצרי חתולים יורדים בחיפוש שלא הזכיר חתול (שירותים)',changes:['rerank cat penalty'],createdAt:at});
p.events.push({at,text:'גרסה 10 נשמרה (סמיכות ב-rerank), לא פורסמה'});p.updatedAt=at;await store.save(p);console.log('saved rev 10');process.exit(0);
