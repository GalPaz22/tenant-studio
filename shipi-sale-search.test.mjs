import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {withShipiSearchRules} from './scripts/shipi-search-rules.mjs';
import {shipiSale,withShipiSaleSearch,shipiSaleRedirectPlugin} from './scripts/shipi-sale-search.mjs';
import {createHookRunner,validateHooks} from './core/tenant-hooks.mjs';
import {buildSearchIndex,createIndexRetriever} from './core/search-index.mjs';

const queries=[...shipiSale.aliases,'BLACK FRIDAY','בלאק-פריידי','black-friday','בלאק–נובמבר','׳בלאק נובמבר׳','  מבצעים  '];
const other=['כיסוי שחור','blackview','כיסוי במבצע','מבצעים אייפון 17','בלאק פריידי כיסוי','not black friday'];
test('Shipi campaign aliases retrieve the active source category, including future members, without old campaigns or unrelated queries',async()=>{
 const base=withShipiSearchRules({productTypes:{cases:{queryAliases:['כיסוי'],categories:[]}},hooks:{transformProduct:{code:'function transformProduct(product,ctx){return product;}'},rewriteQuery:{code:'function rewriteQuery(query,ctx){return query;}'},rerank:{code:'function rerank(matches,query,ctx){return matches.map(p=>p.id);}'}},hookData:{},pipeline:{partialWords:true}} ,{words:{},phrases:[],queries:{},collections:{},labels:{}});
 Object.assign(base,{colors:{},finishes:{},tagDefinitions:{},queryAliases:{},rankingRules:[]});
 const profile=withShipiSaleSearch(base);validateHooks(profile.hooks,profile.hookData);
 assert.deepEqual(profile.hooks,base.hooks,'Preserve merchant-specific SKU and other hook extensions');
 assert.deepEqual(withShipiSaleSearch(profile),profile,'Reapplying the campaign does not accumulate rules');
 const before=createHookRunner(base.hooks,base.hookData),hooks=createHookRunner(profile.hooks,profile.hookData);
 try{
  const card=(id,categories)=>({id,title:'כיסוי שחור '+id,categories,price:50,stockStatus:'instock',tags:[],specifications:{}});
  const products=await hooks.transformProducts([card('current',[shipiSale.category]),card('future',[shipiSale.category]),card('old',['Black Friday']),card('november',['💥 מבצעי נובמבר']),card('unrelated',[])]);
  const get=createIndexRetriever(products,profile,buildSearchIndex(products,'sale'));
  for(const q of queries){const rewritten=await hooks.rewriteQuery(q);assert.equal(rewritten,'sxguard0collection'+shipiSale.collection,q);assert.deepEqual(new Set(get(rewritten).matches.map(p=>p.id)),new Set(['current','future']),q);assert.deepEqual(new Set((await hooks.rerank(products,rewritten)).map(p=>p.id)),new Set(['current','future']),q);}
  for(const q of other)assert.equal(await hooks.rewriteQuery(q),await before.rewriteQuery(q),q);
 }finally{hooks.close();before.close();}
});

test('WordPress campaign routing resolves the current category, preserves product queries and fails open if unavailable',()=>{
 const dir=mkdtempSync(join(tmpdir(),'shipi-sale-'));
 try{
  writeFileSync(join(dir,'plugin.php'),shipiSaleRedirectPlugin());
  execFileSync('php',['-l',join(dir,'plugin.php')]);
  const cases=JSON.stringify([...queries,...other]);
  const stub=`<?php define('ABSPATH',__DIR__); function add_action($a,$b,$c){} function get_term_by($a,$b,$c){return empty($GLOBALS['missing'])?(object)['slug'=>$b]:false;} function is_wp_error($v){return false;} function get_term_link($t,$taxonomy){return '${shipiSale.url}';} require __DIR__.'/plugin.php'; $cases=json_decode('${cases}',true); $out=[]; foreach($cases as $q)$out[]=shipi_sale_search_target($q); $GLOBALS['missing']=true; $out[]=shipi_sale_search_target('מבצעים'); echo json_encode($out);`;
  writeFileSync(join(dir,'check.php'),stub);
  const actual=JSON.parse(execFileSync('php',[join(dir,'check.php')],{encoding:'utf8'}));
  assert.deepEqual(actual,[...queries.map(()=>shipiSale.url),...other.map(()=>false),false]);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
