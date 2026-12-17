// Rev 8: spelling variants from Yasha's term list (screenshot 23.11). Saved to the studio project only, not published.
process.chdir('/Users/galpaz/Desktop/tenant-studio');await import('/Users/galpaz/Desktop/tenant-studio/node_modules/dotenv/config.js');
const R='/Users/galpaz/Desktop/tenant-studio/';const {createStore}=await import(R+'store.mjs');const fs=await import('node:fs');
const store=createStore(R+'data'),id='3f506890-504c-4878-93e8-6d832c4b3fb4';const p=await store.read(id);
const last=p.revisions.at(-1);if(last.number!==7)throw Error('expected rev 7, got '+last.number);
fs.mkdirSync(R+'data/backups',{recursive:true});fs.writeFileSync(R+'data/backups/'+id+'-before-rev8-2026-11-23.json',JSON.stringify(p));
const profile=structuredClone(last.profile);
const add={'מיזרון':'מזרון','מיזרן':'מזרן','מיזרנים':'מזרנים','מיזרונים':'מזרונים','מתכוונות':'מתכוונן','מתכוננות':'מתכוונן','מתכוון':'מתכוונן','מתכונן':'מתכוונן','כורסא':'כורסה','כורסאות':'כורסה','כורסאת':'כורסת','מיתקפל':'מתקפל','נגרייה':'נגריה','סיפריה':'ספרייה','סיפרייה':'ספרייה'};
profile.queryAliases={...profile.queryAliases,...add};
const at=new Date().toISOString();
p.revisions.push({number:8,profile,note:'כתיבים חלופיים מרשימת המונחים של יאשה: מיזרן/מיזרון/מיזרנים, מתכוונות/מתכוננות, כורסא/כורסאות, מיתקפל, נגרייה, סיפריה',changes:['queryAliases +'+Object.keys(add).length],createdAt:at});
p.events.push({at,text:'גרסה 8 נשמרה (אליאסים לכתיבים חלופיים), לא פורסמה'});p.updatedAt=at;await store.save(p);
console.log('saved rev 8',Object.keys(profile.queryAliases).length);process.exit(0);
