process.chdir('/Users/galpaz/Desktop/tenant-studio');await import('/Users/galpaz/Desktop/tenant-studio/node_modules/dotenv/config.js');
const R='/Users/galpaz/Desktop/tenant-studio/';const {exportToDashboard}=await import(R+'core/dashboard-export.mjs');const {createStore}=await import(R+'store.mjs');
const store=createStore(R+'data'),id='3f506890-504c-4878-93e8-6d832c4b3fb4';const p=await store.read(id);
if(p.revisions.at(-1).number!==5)throw Error('expected rev 5');
const result=await exportToDashboard(p,{backups:R+'data/dashboard-backups'});
const at=new Date().toISOString();p.dashboardExport={at,slug:result.slug,dbName:result.manifest.dbName,revision:result.manifest.revision,path:result.path,verified:result.verified?.ok??null};
p.events.push({at,text:`יוצא ל-dashboard-server ופורסם (גרסה ${result.manifest.revision}, ${result.slug})`});p.updatedAt=at;await store.save(p);
console.log(JSON.stringify({slug:result.slug,path:result.path,published:result.published,verified:result.verified,wired:result.wired,backup:result.backup,enable:result.enable},null,1));process.exit(0);
