import 'dotenv/config';
import {createCatalogSync} from '../core/catalog-sync.mjs';
import {getMongo} from '../core/dashboard/core/db.js';

// Deployment/operator entry point; defaults to a read-only status query.
// node scripts/catalog-sync.mjs shipi --enable --run
const [dbName,...flags]=process.argv.slice(2);
if(!dbName||flags.some(f=>!['--enable','--disable','--run'].includes(f))||flags.includes('--enable')&&flags.includes('--disable'))throw Error('Usage: node scripts/catalog-sync.mjs <dbName> [--enable|--disable] [--run]');
const sync=createCatalogSync();
try{
 if(flags.includes('--enable')||flags.includes('--disable'))await sync.configure(dbName,{enabled:flags.includes('--enable'),intervalMinutes:15});
 if(flags.includes('--run')){await sync.queue(dbName);await sync.run(dbName);}
 const status=await sync.status(dbName);console.log(JSON.stringify(status,null,2));
 if(flags.includes('--run')&&status.status==='failed')process.exitCode=1;
}finally{sync.stop();await (await getMongo()).close();}
