import { MongoClient } from 'mongodb';import {writeFile} from 'node:fs/promises';
import {readTakeoverAnalytics} from '../../tmp/semantix-real-analytics/lib/takeover-analytics.js';
const c=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI,{serverSelectionTimeoutMS:15000});await c.connect();
try{const d=await readTakeoverAnalytics(c,'rikushet',{useCache:false});await writeFile(new URL('conversion-2026-11-24.json',import.meta.url),JSON.stringify(d,null,1),{mode:0o600});console.log('ok',d.generatedAt,d.window.to)}finally{await c.close()}
