import 'dotenv/config';import {MongoClient} from 'mongodb';
const [dir,...qs]=process.argv.slice(2);const {createTenantSearch,createRowLoader}=await import(dir+'/tenants/carmella/search.mjs');
const c=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI);await c.connect();const db=c.db('carmella');
const search=createTenantSearch({loadRows:createRowLoader()});
for(const query of qs){const r=await search({collection:db.collection('products'),moduleStore:null,request:{query,limit:50}});console.log(query,r.matches.length,JSON.stringify(r.metadata.functions||[]),JSON.stringify(r.metadata.functionErrors||r.metadata.rewriteError||null));}
await c.close();process.exit(0);
