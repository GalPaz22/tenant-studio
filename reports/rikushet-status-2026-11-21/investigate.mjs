import { MongoClient } from 'mongodb';
import { readFile, writeFile } from 'node:fs/promises';
const dir=new URL('./',import.meta.url),base=JSON.parse(await readFile(new URL('dashboard.json',dir))),from=new Date(base.purchases.window.from),to=new Date(base.generatedAt);
const c=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI,{serverSelectionTimeoutMS:10000,retryWrites:false});
const at=r=>r.received_at||r.created_at||r.timestamp;
try{
 await c.connect();const db=c.db('rikushet');
 const os=await db.collection('checkout_events').find({'items.id':/^nm10416_071$/i,event_type:'checkout_completed',timestamp:{$gte:from.toISOString(),$lt:to.toISOString()}},{projection:{_id:0,session_id:1,visit_id:1,order_id:1,items:1,timestamp:1,received_at:1,total_price:1,currency:1,financial_status:1,status:1,ab_tests:1}}).toArray();
 if(!os.length)throw Error('No target order');
 const reports=[];
 for(const o of os){
  const projection={_id:0,session_id:1,sessionId:1,visit_id:1,search_id:1,event_id:1,click_id:1,product_id:1,card_path:1,product_url:1,search_query:1,query:1,timestamp:1,received_at:1,created_at:1,ab_tests:1,search_link:1,event_type:1,searchMode:1,user_agent:1};
  const [clicks,carts,queries]=await Promise.all(['product_clicks','tracking_events','queries'].map(name=>db.collection(name).find({$or:[{session_id:o.session_id},{sessionId:o.session_id}]},{projection,maxTimeMS:20000}).toArray()));
  const refs=clicks.filter(r=>/nm10416_071/i.test(r.card_path||r.product_url||''));
  const relevant=new Set(refs.map(r=>r.search_id));
  const ids=refs.map(r=>r.product_id).filter(Boolean);
  const products=await db.collection('products').find({$or:[{sku:/^nm10416_071$/i},{id:{$in:[...ids,'NM10416_071','nm10416_071']}},{'siteCard.productId':{$in:ids}}]},{projection:{_id:0,id:1,sku:1,name:1,title:1,'siteCard.productId':1,'siteCard.sku':1}}).toArray();
  const shape=r=>({at:at(r),arm:r.ab_tests?.semantix_takeover,query:r.query||r.search_query||null,lane:r.search_link||null,mode:r.searchMode||null,product:r.product_id||null,path:r.card_path||r.product_url||null,sameVisit:r.visit_id===o.visit_id,searchContextFound:queries.some(q=>q.search_id===r.search_id&&q.visit_id===r.visit_id),botUserAgent:/bot|crawl|spider|headless/i.test(r.user_agent||'')});
  const signature=r=>JSON.stringify([r.query,r.searchMode,r.ab_tests?.semantix_takeover,r.visit_id===o.visit_id]);
  const groupedQueries=[...new Map(queries.filter(q=>relevant.has(q.search_id)).map(q=>[signature(q),shape(q)])).values()];
  const order={arm:o.ab_tests?.semantix_takeover,at:at(o),total:o.total_price,currency:o.currency,status:o.status||o.financial_status||null,items:o.items.map(i=>({sku:i.id,name:i.name,quantity:i.quantity,price:i.price}))};
  reports.push({order,products,clicks:refs.map(shape),carts:carts.filter(r=>r.event_type==='add_to_cart_confirmed'&&relevant.has(r.search_id)).map(shape),queryContexts:groupedQueries});
 }
 await writeFile(new URL('native-discrepancy.json',dir),JSON.stringify(reports,null,2),{mode:0o600});console.log(JSON.stringify(reports,null,2));
}finally{await c.close();}
