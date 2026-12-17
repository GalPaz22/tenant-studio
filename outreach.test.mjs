import {test} from 'node:test';
import assert from 'node:assert/strict';
import {evidence,reportHtml,templateDrafts,cleanDrafts,draftMessages,nextStep,LINKEDIN_NOTE_MAX} from './core/outreach.mjs';

const audit={host:'shop.co.il',title:'Shop',status:'audited',score:42,zeroRate:50,auditedAt:'2026-09-26T10:00:00Z',
 searchUrl:'https://shop.co.il/?s={q}',
 fixes:[{label:'שגיאות הקלדה',fix:'צריך התאמה עמומה',examples:['מוגתים']}],
 results:[
  {q:'מותגים',kind:'head',measurable:true,count:19,pass:true},
  {q:'מוגתים',kind:'typo',of:'מותגים',measurable:true,count:0,pass:false,reason:'0 תוצאות'},
  {q:'מוצרים אקולוגיים',kind:'head',measurable:true,count:0,pass:false,reason:'0 תוצאות'},
  {q:'מתנה לאבא',kind:'natural',measurable:true,count:3,pass:false,reason:'לא רלוונטי',titles:['עט','מחברת']},
  {q:'<script>',kind:'brand',measurable:true,count:0,pass:false},
 ]};

test('evidence puts the contrast first, then zero results on things the store sells',()=>{
 const ev=evidence(audit);
 assert.equal(ev[0].q,'מוגתים');assert.equal(ev[0].contrast,true);assert.equal(ev[0].ofCount,19);
 assert.equal(ev[1].rank,1);
 assert.ok(ev[0].url.includes(encodeURIComponent('מוגתים')));
 assert.ok(!ev.some(e=>e.q==='מותגים'));
});

test('report escapes store data and carries the sender',()=>{
 const html=reportHtml(audit,{sender:{name:'גל',email:'g@x.co'},contact:{name:'דנה'}});
 assert.ok(!html.includes('<script>'));assert.ok(html.includes('&lt;script&gt;'));
 assert.ok(html.includes('הוכן עבור דנה'));assert.ok(html.includes('mailto:g@x.co'));
 assert.ok(html.includes('noindex'));
});

test('template drafts quote the findings and keep the LinkedIn note short',()=>{
 const d=templateDrafts(audit,{contact:{name:'דנה כהן'},sender:{name:'גל'},reportUrl:'https://r/x/'});
 assert.ok(d.email.body.startsWith('היי דנה,'));assert.ok(d.email.body.includes('https://r/x/'));
 assert.ok(d.email.body.includes('לא אפנה שוב'));
 assert.ok(d.linkedin_connect.length<=LINKEDIN_NOTE_MAX);assert.ok(!d.linkedin_connect.includes('https://'));
});

test('model drafts are cleaned; a long LinkedIn note falls back; a failing model falls back to the template',async()=>{
 const fb=templateDrafts(audit);
 const d=cleanDrafts({email:{subject:'נושא',body:'גוף'},linkedin_connect:'x'.repeat(400)},fb);
 assert.equal(d.email.subject,'נושא');assert.equal(d.linkedin_connect,fb.linkedin_connect);assert.equal(d.followup_1,fb.followup_1);
 const r=await draftMessages(audit,{ask:async()=>{throw Error('down');}});
 assert.equal(r.by,'template');
});

test('follow-ups are due 4 and 10 days after the first message',()=>{
 assert.equal(nextStep([]),null);
 const first={kind:'first',at:'2026-11-01T09:00:00Z'};
 assert.deepEqual(nextStep([first]),{key:'followup_1',due:'2026-11-05T09:00:00.000Z'});
 assert.equal(nextStep([first,{kind:'followup_1'}]).due,'2026-11-11T09:00:00.000Z');
 assert.equal(nextStep([first,{kind:'followup_1'},{kind:'followup_2'}]),null);
});
