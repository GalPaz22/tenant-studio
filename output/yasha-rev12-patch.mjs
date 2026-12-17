// Rev 12: מיזרון→מזרן (no chain), "מיטה וחצי" linked to the 120-wide beds. Saved only, not published.
process.chdir('/Users/galpaz/Desktop/tenant-studio');await import('/Users/galpaz/Desktop/tenant-studio/node_modules/dotenv/config.js');
const R='/Users/galpaz/Desktop/tenant-studio/';const {createStore}=await import(R+'store.mjs');const fs=await import('node:fs');const {createHash}=await import('node:crypto');
const store=createStore(R+'data'),id='3f506890-504c-4878-93e8-6d832c4b3fb4';const p=await store.read(id);
const last=p.revisions.at(-1);if(last.number!==11)throw Error('expected rev 11');
fs.writeFileSync(R+'data/backups/'+id+'-before-rev12-2026-11-25.json',JSON.stringify(p));
const profile=structuredClone(last.profile),at=new Date().toISOString();
const al={'מיזרון':'מזרן','מיזרונים':'מזרנים'};
profile.queryAliases={...profile.queryAliases,...al};profile.hookData={...profile.hookData,typedAliases:{...profile.hookData.typedAliases,...al}};
const rules=(profile.scopedAliases||[]).filter(r=>r.term!=='מיטה וחצי');
rules.push({id:'alias-'+createHash('sha256').update('מיטה וחצי').digest('hex').slice(0,16),term:'מיטה וחצי',productIds:['20291','9790','9777']});
profile.scopedAliases=rules;
p.revisions.push({number:12,profile,note:'מיזרון→מזרן; מיטה וחצי מקושר למיטות 120 (אורלי, בסיסי מיטה 120X190)',changes:['aliases','scopedAliases מיטה וחצי'],createdAt:at});
p.events.push({at,text:'גרסה 12 נשמרה, לא פורסמה'});p.updatedAt=at;await store.save(p);console.log('saved rev 12');process.exit(0);
