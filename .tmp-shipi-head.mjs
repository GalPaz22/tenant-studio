import 'dotenv/config';import {MongoClient} from 'mongodb';
const c=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI);await c.connect();
console.log('head',await c.db('shipi').collection('semantix_module').findOne({_id:'shipi:head'},{projection:{revision:1,digest:1}}));await c.close();
