import test from 'node:test';
import assert from 'node:assert/strict';
import {parseToylandListing} from './core/tenants/toyland-catalog.mjs';
const card=(id,name='צעצוע מעץ')=>`<div class="layout_list_item" id="item_id_${id}"><a href=" /items/${id}-toy "><img data-original="https://cdn.example/toy.jpg"></a><h4 class="title">${name}</h4><p class="price">129 ₪</p><p class="origin_price">199 ₪</p><div class="brand_json">{"title":"מותג"}</div></div>`;
test('Toyland import isolates the product grid, retains observed prices and unknown inventory',()=>{
 const html=`<span class="results">תוצאות: 39,064</span><div id="bg_middle">${card(1)}${card(2)}</div><footer>${card(999)}</footer><div class="pagination"><a rel="next" href="/search?items=all&amp;page=2">הבא</a></div>`;
 const r=parseToylandListing(html,'https://www.toyland.co.il/search?items=all',{metadata:{1:{code:'SKU',category_title:'צעצועים'}}});
 assert.equal(r.total,39064);assert.equal(r.rows.length,2);assert.equal(r.cardCount,2);assert.deepEqual(r.errors,[]);
 assert.equal(r.rows[0].price,129);assert.equal(r.rows[0].regularPrice,199);assert.equal(r.rows[0].stockStatus,'unknown');assert.equal(r.rows[0].sku,'SKU');assert.deepEqual(r.rows[0].categories,['צעצועים']);
 assert.equal(r.next,'https://www.toyland.co.il/search?items=all&page=2');
});
test('Toyland import reports malformed products and rejects unrelated pagination',()=>{
 const r=parseToylandListing(`<div id="bg_middle">${card(1,'')}${card(2).replace(' /items/2-toy ','https://other.example/items/2')}</div><div class="pagination"><a rel="next" href="https://other.example/search?items=all">next</a></div>`,'https://www.toyland.co.il/search?items=all');
 assert.equal(r.rows.length,0);assert.equal(r.errors.length,2);assert.equal(r.next,null);
});
