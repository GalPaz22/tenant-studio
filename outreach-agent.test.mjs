import {test} from 'node:test';
import assert from 'node:assert/strict';
import {intlPhone,reachOptions,searchUrlFor,examplesLine,pitchText,introText,readReplyPlain,readReply,pitchTarget} from './core/outreach-agent.mjs';

test('Israeli numbers become international, service numbers are dropped',()=>{
 assert.equal(intlPhone('052-123-4567'),'972521234567');
 assert.equal(intlPhone('+972 3 528 8001'),'97235288001');
 assert.equal(intlPhone('*6789'),null);
});

test('reach: published WhatsApp first, then mobiles, landlines marked, platform e-mails left out',()=>{
 const r=reachOptions({whatsapp:['972732130507'],phones:['099511933','0541234567','15335662825'],emails:['leonid@konimbo.co.il','info@shop.co.il']});
 assert.deepEqual(r.map(o=>[o.channel,o.to,o.label]),[['whatsapp','972732130507','וואטסאפ מהאתר'],['whatsapp','972541234567','נייד'],['whatsapp','97299511933','קווי'],['email','info@shop.co.il','מייל']]);
 assert.ok(r[2].note);
});

test('search link fills the query placeholder, encoded or not',()=>{
 assert.equal(searchUrlFor({shopperUrl:'https://a.co.il/?s=%7Bq%7D'},'ספל'),'https://a.co.il/?s=%D7%A1%D7%A4%D7%9C');
 assert.equal(searchUrlFor({searchUrl:'https://a.co.il/search?q={q}'},'cup'),'https://a.co.il/search?q=cup');
});

test('the examples sentence reads like the hand-written pitch',()=>{
 assert.equal(examplesLine([{q:'קעריות מרק',count:4},{q:'ספלי קפה',count:2},{q:'מראות',count:9}]),'כשמחפשים קעריות מרק מקבלים תוצאות לא קשורות, כנ׳׳ל בספלי קפה, מראות');
 assert.equal(examplesLine([{q:'Le Creuset',count:0},{q:'iPhone',count:0}]),'כשמחפשים Le Creuset לא מקבלים אף תוצאה, כנ׳׳ל ב-iPhone');
});

test('pitch greets the contact by first name and keeps the template',()=>{
 const t=pitchText({host:'a.co.il'},[{q:'מראות',count:3}],{name:'דנה לוי'});
 assert.match(t,/^היי דנה \(:/);assert.match(t,/והוא ממש גרוע- כשמחפשים מראות מקבלים תוצאות לא קשורות, ועוד המון חיפושים/);
 assert.match(introText({host:'a.co.il'}),/a\.co\.il/);
});

test('replies: a number or address is a contact, a refusal closes, the model result wins when present',async()=>{
 assert.equal(readReplyPlain('תדבר עם יוסי 050-1112233').kind,'contact');
 assert.equal(readReplyPlain('לא מעוניינים תודה').kind,'not_interested');
 const r=await readReply({host:'a.co.il'},[{me:false,text:'שלח לי למייל dana@a.co.il'}],{ask:async()=>({kind:'contact',name:'דנה',email:''})});
 assert.equal(r.email,'dana@a.co.il');assert.equal(r.name,'דנה');
 assert.deepEqual(pitchTarget(r,'972500000000'),{channel:'email',to:'dana@a.co.il'});
 assert.deepEqual(pitchTarget({kind:'send_here'},'972500000000'),{channel:'whatsapp',to:'972500000000'});
});

import {dropFurniture,strength,learnFrom,proofLine,finderPrompt} from './core/query-finder.mjs';
test('finder: furniture titles drop out, proof needs a verdict, Gal teaches by keeping and deleting',()=>{
 const r=dropFurniture([{q:'a',measurable:true,count:3,titles:['menu1','x']},{q:'b',measurable:true,count:2,titles:['menu1']},{q:'c',measurable:true,count:2,titles:['menu1','y']},{q:'d',measurable:true,count:1,titles:['menu1','z']}]);
 assert.deepEqual(r[0].titles,['x']);assert.equal(r[1].measurable,false);
 assert.equal(strength({measurable:true,pass:false,count:0},{measurable:true,count:12}),100);
 assert.equal(strength({measurable:true,pass:false,count:5}),0);
 assert.equal(strength({measurable:true,pass:false,count:5,relevant:0}),60);
 assert.equal(proofLine({count:0,base:'מעיל פרווה',baseCount:12}),'0 תוצאות, אבל "מעיל פרווה" מחזיר 12');
 const l=learnFrom({},{host:'a.co.il',title:'A',suggested:['מעילי פרווה','סניקרס'],submitted:['מעילי פרווה','ספלי קפה']});
 assert.deepEqual(l.liked.map(x=>x.q),['מעילי פרווה','ספלי קפה']);assert.deepEqual(l.rejected.map(x=>x.q),['סניקרס']);
 assert.match(finderPrompt({title:'A',host:'a.co.il',nav:[],products:[],learned:l}),/Gal threw away[\s\S]*סניקרס/);
});
