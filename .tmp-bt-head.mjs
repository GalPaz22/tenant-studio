import 'dotenv/config';import {MongoClient} from 'mongodb';import {readPublished} from '/Users/galpaz/Desktop/tenant-studio/core/module-publish.mjs';import {readFile} from 'node:fs/promises';
const p=JSON.parse(await readFile('/Users/galpaz/Desktop/tenant-studio/data/b553bbf7-58f9-4412-b0d9-9a11fad0697b.json','utf8'));
const c=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI);await c.connect();
const h=await readPublished(p,'tenant-b553bbf7',{client:c});console.log('head',h.revision,h.publishedAt);await c.close();
const [a,b]=p.revisions.slice(-2);for(const k of new Set([...Object.keys(a.profile.hooks),...Object.keys(b.profile.hooks)]))if(JSON.stringify(a.profile.hooks[k]?.code)!==JSON.stringify(b.profile.hooks[k]?.code))console.log('changed hook',k);
console.log(JSON.stringify(a.profile.hookData)===JSON.stringify(b.profile.hookData)?'hookData same':'hookData changed');
