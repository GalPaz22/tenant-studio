import { MongoClient } from 'mongodb';
import { readFile, writeFile } from 'node:fs/promises';
const dir=new URL('./',import.meta.url),base=JSON.parse(await readFile(new URL('dashboard.json',dir))),from=new Date(base.purchases.window.from),to=new Date(base.generatedAt);
const c=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI,{serverSelectionTimeoutMS:10000,retryWrites:false});
const at=r=>r.received_at||r.created_at||r.timestamp;
try{
 await c.connect();const db=c.db('rikushet');
 const os=await db.collection('checkout_events').find({'items.id':/^15110800013$/i,event_type:'checkout_completed',timestamp:{$gte:from.toISOString(),$lt:to.toISOString()}},{projection:{_id:0,session_id:1,visit_id:1,order_id:1,items:1,timestamp:1,received_at:1,total_price:1,currency:1,financial_status:1,status:1,ab_tests:1}}).toArray();
 if(!os.length)throw Error('No target order');
 const reports=[];
 for(const o of os){
  const projection={_id:0,session_id:1,sessionId:1,visit_id:1,search_id:1,event_id:1,click_id:1,product_id:1,card_path:1,product_url:1,search_query:1,query:1,timestamp:1,received_at:1,created_at:1,ab_tests:1,search_link:1,event_type:1,searchMode:1,user_agent:1,source:1,query_source:1,zero_results:1,searchStatus:1,searchEngine:1,searchRevision:1,deliveredIds:1,deliveredProducts:1,page_url:1,referrer:1};
  const [clicks,carts,queries]=await Promise.all(['product_clicks','tracking_events','queries'].map(name=>db.collection(name).find({$or:[{session_id:o.session_id},{sessionId:o.session_id}]},{projection,maxTimeMS:20000}).toArray()));
  const refs=clicks.filter(r=>/15110800013/i.test(r.card_path||r.product_url||''));
  const relevant=new Set(refs.map(r=>r.search_id));
  const ids=refs.map(r=>r.product_id).filter(Boolean);
  const products=await db.collection('products').find({$or:[{sku:/^15110800013$/i},{id:{$in:[...ids,'15110800013','15110800013']}},{'siteCard.productId':{$in:ids}}]},{projection:{_id:0,id:1,sku:1,name:1,title:1,'siteCard.productId':1,'siteCard.sku':1}}).toArray();
  const shape=r=>({at:at(r),arm:r.ab_tests?.semantix_takeover,query:r.query||r.search_query||null,lane:r.search_link||null,mode:r.searchMode||null,source:r.source||null,querySource:r.query_source||null,engine:r.searchEngine||null,revision:r.searchRevision||null,zeroResults:r.zero_results??null,status:r.searchStatus||null,deliveredIds:r.deliveredIds||null,deliveredProducts:r.deliveredProducts||null,pageUrl:r.page_url||null,referrer:r.referrer||null,clientAt:r.timestamp,clickReferenceFound:r.click_id?refs.some(c=>c.event_id===r.click_id&&c.search_id===r.search_id&&c.visit_id===r.visit_id):null,product:r.product_id||null,path:r.card_path||r.product_url||null,sameVisit:r.visit_id===o.visit_id,searchContextFound:queries.some(q=>q.search_id===r.search_id&&q.visit_id===r.visit_id),botUserAgent:/bot|crawl|spider|headless/i.test(r.user_agent||'')});
  const signature=r=>JSON.stringify([r.query,r.searchMode,r.ab_tests?.semantix_takeover,r.visit_id===o.visit_id]);
  const groupedQueries=[...new Map(queries.filter(q=>relevant.has(q.search_id)).map(q=>[signature(q),shape(q)])).values()];
  const order={arm:o.ab_tests?.semantix_takeover,at:at(o),total:o.total_price,currency:o.currency,status:o.status||o.financial_status||null,items:o.items.map(i=>({sku:i.id,name:i.name,quantity:i.quantity,price:i.price}))};
  reports.push({order,products,clicks:refs.map(shape),carts:carts.filter(r=>r.event_type==='add_to_cart_confirmed'&&relevant.has(r.search_id)).map(shape),queryContexts:groupedQueries});
 }
 const user=await c.db('users').collection('users').findOne({username:'rikushet'},{projection:{_id:0,apiKey:1}});
 const head=await db.collection('semantix_module').findOne({_id:'rikushet:head'},{projection:{_id:0,revision:1,digest:1,publishedAt:1}});
 const response=await fetch('https://api.semantix-ai.com/search',{method:'POST',headers:{'content-type':'application/json','x-api-key':user.apiKey,'x-semantix-preview':'dashboard'},body:JSON.stringify({query:'כירת גז',modern:true,limit:24}),signal:AbortSignal.timeout(60000)});
 const body=await response.json(),matches=body.products||body.matches||[];
 const liveSearch={at:new Date().toISOString(),query:'כירת גז',httpStatus:response.status,tenant:response.headers.get('x-semantix-tenant'),returned:matches.length,total:body.total,status:body.status,metadata:body.metadata,products:matches.map(x=>({id:x.id,name:x.title||x.name}))};
 const out={head,reports,liveSearch};
 await writeFile(new URL('gas-proof.json',dir),JSON.stringify(out,null,2),{mode:0o600});console.log(JSON.stringify(out,null,2));
}finally{await c.close();}
