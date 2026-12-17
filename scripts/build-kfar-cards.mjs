// Kfar HaShaashuim: the store's own search-result cards for the demo's native mode.
// Input: tmp/kfar-cards/cards.b64 (base64 gzip JSON {skeleton, cards, miss}) read in a browser from the store's own
// search page for each product number (/search?q=<id>), the way a visitor sees it. This script makes no requests.
// Output: reports/kfar-demo/store-cards.json {skeleton, cards:{id:{field:html}}, capturedAt}.
import {readFile,writeFile} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import {resolve} from 'node:path';

const input=resolve(process.argv[2]||'tmp/kfar-cards/cards.b64'),output=resolve('reports/kfar-demo/store-cards.json');
const raw=JSON.parse(gunzipSync(Buffer.from((await readFile(input,'utf8')).trim(),'base64')).toString('utf8'));
if(!raw.skeleton||!raw.cards)throw Error('No skeleton or cards in '+input);
const products=JSON.parse(await readFile(resolve('reports/kfar-demo/catalog.json'),'utf8'));
const catalog=new Set(products.map(p=>String(p.id)));
// The store writes href="  /items/…\n": the skeleton keeps one {{href}} hole per link, filled with that exact value.
const cards={},brandJson=new Map();
for(const [id,c] of Object.entries(raw.cards)){
 const {id:_,...fields}=c;
 if(fields.brandt&&fields.bjson)brandJson.set(fields.brandt.trim(),fields.bjson);
 if(catalog.has(id))cards[id]={...fields,href:'  '+fields.href+'\n'};
}
// A product the store was not asked for keeps what is known without asking: its brand's logo data (from another
// card of that brand) and its store category title (the sample's sub-category names, a few spelled as the store does).
// Its badges stay empty: they differ product by product.
const storeCategory={'LEGO לגו':'LEGO','פליימוביל':'PLAYMOBILE','כסאות אוכל ובוסטרים':'כסאות אוכל וטרמפולינות'};
const mains=new Set(['בובות, דמויות ומשחקי דימיון','הרכבה, בניה ויצירה','חוץ, פנאי ומשחקי קיץ','משחקי קופסה, פאזלים ואספנות','כלי רכיבה וגלגלים','אירועים, חגים ומתנות','מוצרי תינוקות, גיל הרך והורים','מבצעים','מבצעי חנוכה']);
for(const p of products){
 const id=String(p.id);if(cards[id])continue;
 const sub=(p.categories||[]).filter(c=>!mains.has(c)).map(c=>storeCategory[c]||c).at(-1);
 const partial={};if(sub)partial.cat=sub;const bj=brandJson.get((p.brand||'').trim());if(bj)partial.bjson=bj;
 if(Object.keys(partial).length)cards[id]={...partial,partial:true};
}
await writeFile(output,JSON.stringify({skeleton:raw.skeleton,capturedAt:raw.capturedAt||new Date().toISOString(),cards}));
const own=Object.values(cards).filter(c=>!c.partial).length;
console.log(JSON.stringify({storeCards:own,partial:Object.keys(cards).length-own,none:catalog.size-Object.keys(cards).length,catalog:catalog.size,notOnStore:(raw.miss||[]).length,brands:brandJson.size}));
