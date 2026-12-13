import test from 'node:test';
import assert from 'node:assert/strict';
import { existingProject } from './existing-client.mjs';
import { installCustomerChat } from './core/customer-chat.mjs';
import { campaignEvidence } from './core/campaign-chat.mjs';

const message = 'קדם את היינות\n\n[הקשר אוטומטי לקמפיין]\n1 "אוראוס יין כתום"\n1 "שרדונה לבן"';
test('only visible matching Mano cards enter the campaign', () => {
  const cards = [{id:'1',title:'אוראוס | יין כתום',stockStatus:'instock'}, {title:'שרדונה לבן',hidden:true,stockStatus:'instock'}, {title:'יין אחר',stockStatus:'instock'}];
  assert.equal(campaignEvidence('other',message,cards),null);
  const result = campaignEvidence('manoVino',message,cards);
  assert.deepEqual(result.matches.map(c=>c.id),['1']);
  assert.deepEqual(result.unavailable,['שרדונה לבן']);
});
for (const mode of ['malformed','recovered','budget']) test('customer campaign '+mode, async () => {
  const p=existingProject('Mano Vino',{dbName:'manoVino'},[{id:'1',name:'אוראוס יין כתום',stockStatus:'instock'}]);
  const events=[],prompts=[];
  const store={read:async()=>structuredClone(p),metas:async()=>[{id:p.id,dbName:'manoVino'}]};
  const api=installCustomerChat({use(){},post(){}},{store,locked:async(_,fn)=>fn(),resolveTenant:async()=>({dbName:'manoVino'}),services:()=>({workspaceContext:async()=>null}),judge:()=>async()=>assert.fail(),model:()=>async prompt=>{
    prompts.push(prompt);
    if(prompts.length===1)return {tools:[{name:'hide_products',term:'סבון',hidden:true}]};
    if(mode==='budget')return {tools:[{name:'find_products',contains:'יין '+prompts.length}]};
    if(mode==='recovered'&&prompts.length===3)return {message:'התשובה התקבלה'};
    return prompts.length===2 ? {tools:[],message:' '} : {broken:true};
  }});
  await api.turn({body:{dbName:'manoVino',message}},{on(){},status(){return this},set(){return this},flushHeaders(){},write(line){events.push(JSON.parse(line))},end(){}});
  const done=events.at(-1);
  assert.equal(done.type,'done',JSON.stringify(done));
  assert.match(prompts[0],/"campaign":/);
  if(mode==='recovered'){assert.match(done.summary,/התקבלה/);return;}
  assert.equal(done.modelCalls,mode==='budget'?24:4);
  assert.deepEqual(done.actions,[]);
  assert.equal(done.draft,null);
  assert.match(done.summary,/אוראוס/);
  assert.match(done.summary,/לא נשמר/);
  assert.equal(events.at(-2).type,'answer_reset');
});
