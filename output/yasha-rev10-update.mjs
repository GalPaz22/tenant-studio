// Rev 10 final: adjacency + cat penalty + מזרון alias. Saved only, not published.
process.chdir('/Users/galpaz/Desktop/tenant-studio');await import('/Users/galpaz/Desktop/tenant-studio/node_modules/dotenv/config.js');
const R='/Users/galpaz/Desktop/tenant-studio/';const {createStore}=await import(R+'store.mjs');const fs=await import('node:fs');
const store=createStore(R+'data'),id='3f506890-504c-4878-93e8-6d832c4b3fb4';const p=await store.read(id);const r=p.revisions.at(-1);if(r.number!==10)throw Error('rev');
const at=new Date().toISOString();r.profile.hooks.rerank={...r.profile.hooks.rerank,code:fs.readFileSync(R+'output/yasha-rev10-code.txt','utf8'),updatedAt:at};
r.profile.queryAliases={...r.profile.queryAliases,'מזרון':'מזרן','מזרונים':'מזרנים'};
r.note='rerank: צירוף מילים רצוף קודם (בית עץ), מוצרי חתולים יורדים כשלא הוקלד חתול; מזרון→מזרן';r.changes=['rerank adjacency + cat penalty','aliases מזרון'];
p.updatedAt=at;await store.save(p);console.log('ok');process.exit(0);
