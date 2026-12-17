// Rev 11: rerank maps typed spelling variants through single-word aliases (מזרון→מזרן). Saved only, not published.
process.chdir('/Users/galpaz/Desktop/tenant-studio');await import('/Users/galpaz/Desktop/tenant-studio/node_modules/dotenv/config.js');
const R='/Users/galpaz/Desktop/tenant-studio/';const {createStore}=await import(R+'store.mjs');const fs=await import('node:fs');
const store=createStore(R+'data'),id='3f506890-504c-4878-93e8-6d832c4b3fb4';const p=await store.read(id);
const last=p.revisions.at(-1);if(last.number!==10)throw Error('expected rev 10');
fs.writeFileSync(R+'data/backups/'+id+'-before-rev11-2026-11-25.json',JSON.stringify(p));
const profile=structuredClone(last.profile),at=new Date().toISOString();
profile.hooks.rerank={...profile.hooks.rerank,code:fs.readFileSync(R+'output/yasha-rev11-code.txt','utf8'),updatedAt:at};
profile.hookData={...profile.hookData,typedAliases:JSON.parse(fs.readFileSync(R+'output/yasha-rev11-aliases.json','utf8'))};
p.revisions.push({number:11,profile,note:'rerank מתרגם כתיבים חלופיים לפי האליאסים (מזרון→מזרן) לפני ההתאמה לכותרת',changes:['hookData.typedAliases','rerank alias-aware'],createdAt:at});
p.events.push({at,text:'גרסה 11 נשמרה (rerank מכיר אליאסים), לא פורסמה'});p.updatedAt=at;await store.save(p);console.log('saved rev 11');process.exit(0);
