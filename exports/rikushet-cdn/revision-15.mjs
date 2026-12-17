// Revision 15 (studio only): shoppers' spellings of products the store carries search the store's own words.
// From the 24.11 replay of 2,494 real queries: these fell to the always-results filler (suitcases) although the product exists.
const ROOT='/Users/galpaz/Desktop/tenant-studio',ID='5abfb35b-d727-4424-a8b1-ad3dc1940a59';
const {createStore}=await import(ROOT+'/store.mjs'),{validateHooks,createHookRunner}=await import(ROOT+'/core/tenant-hooks.mjs');
const store=createStore(ROOT+'/data'),p=await store.read(ID);
if(String(p.revisions.at(-1).note||'').startsWith('כתיב'))p.revisions.pop();
const prev=p.revisions.at(-1),at=new Date().toISOString(),profile=structuredClone(prev.profile);
const old=profile.hooks.rewriteQuery.code;
if(!/return query;\s*}\s*$/.test(old))throw Error('unexpected rewriteQuery shape');
const rule=`  // Spellings of products the store carries (replay of real queries, 24.11): search the store's own words.
  const n = q.toLowerCase().replace(/\\s+/g, ' ');
  if (/^גזיה$/.test(n)) return 'גזייה';
  if (/^מזרון( שטח)?$/.test(n) || /^מזרן שטח$/.test(n)) return 'מזרן';
  if (/^נעלי (הרים|הר)$/.test(n)) return 'נעלי טיולים';
  if (/^מכנס(יים|ים)? תרמי(ים|ות)?$/.test(n)) return 'מכנס תרמי';
  if (/^g[\\s-]?sh(o|oc|ock)?$/.test(n)) return 'g shock';
  if (/^מקל$/.test(n)) return 'מקל הליכה';
  return query;
}`;
const code=old.replace(/\s*return query;\s*}\s*$/,'\n'+rule);
profile.hooks.rewriteQuery={...profile.hooks.rewriteQuery,code,note:profile.hooks.rewriteQuery.note+'; כתיבים נפוצים (גזיה, מזרון שטח, נעלי הרים, מכנסיים תרמיים, g sh, מקל)',updatedAt:at};
validateHooks(profile.hooks,profile.hookData);
p.revisions.push({number:prev.number+1,profile,note:'כתיבים נפוצים של מוצרים שבחנות מחפשים את שם המוצר בחנות',changes:['hooks'],createdAt:at});
p.events.push({text:`גרסה ${prev.number+1}: כתיבים נפוצים → שם המוצר בחנות`,at});p.events=p.events.slice(-100);p.updatedAt=at;
await store.save(p);console.log('revision',prev.number+1,'saved');
const r=createHookRunner(profile.hooks,profile.hookData,{tenant:ID});
try{for(const q of ['גזיה','מזרון שטח','מזרן שטח','מזרון','נעלי הרים','מכנסיים תרמיים','מכנס תרמים','g sh','g sho','G-SH','gshock','מקל','מקל הליכה','מזרן','כירת גז','כיריים גז','kiwi','גז פלפל','תיק','גזיית','מקלות','נעלי טיולים','g shock'])console.log(JSON.stringify(q),'→',JSON.stringify(await r.rewriteQuery(q)));}finally{r.close();}
