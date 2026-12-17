// Rev 9: rerank treats the construct form (מראה→מראת/מראות, כורסה→כורסת) as a title hit. Saved only, not published.
process.chdir('/Users/galpaz/Desktop/tenant-studio');await import('/Users/galpaz/Desktop/tenant-studio/node_modules/dotenv/config.js');
const R='/Users/galpaz/Desktop/tenant-studio/';const {createStore}=await import(R+'store.mjs');const fs=await import('node:fs');
const store=createStore(R+'data'),id='3f506890-504c-4878-93e8-6d832c4b3fb4';const p=await store.read(id);
const last=p.revisions.at(-1);if(last.number!==8)throw Error('expected rev 8, got '+last.number);
fs.writeFileSync(R+'data/backups/'+id+'-before-rev9-2026-11-25.json',JSON.stringify(p));
const profile=structuredClone(last.profile);const at=new Date().toISOString();
profile.hooks.rerank={...profile.hooks.rerank,code:fs.readFileSync(R+'output/yasha-rev9-code.txt','utf8'),updatedAt:at};
p.revisions.push({number:9,profile,note:'rerank: סמיכות (מראה→מראת/מראות, כורסה→כורסת) נחשבת התאמה בכותרת',changes:['rerank construct form'],createdAt:at});
p.events.push({at,text:'גרסה 9 נשמרה (סמיכות ב-rerank), לא פורסמה'});p.updatedAt=at;await store.save(p);console.log('saved rev 9');process.exit(0);
