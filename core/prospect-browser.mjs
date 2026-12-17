// A rendered-page reader for the search audit: the store's results page as a shopper's browser shows it, after its
// JavaScript ran. Used only when the plain HTML read cannot measure the search (client-rendered results, search vendors).
// Drives the Chrome already installed on this Mac, headless, with its own honest user agent. A bot challenge is reported
// as blocked and the audit stops there: this does not try to get past bot protection.
import {chromium} from 'playwright-core';

const CHALLENGE=/needs to be verified|challenge-platform|cf-chl|just a moment\.\.\.|attention required|verify you are human|captcha|px-captcha|perimeterx|datadome/i;
const BLOCK_TYPES=new Set(['image','media','font']);

export function browserFetcher({timeoutMs=30000,settleMs=1500,idleMs=8000,channel=process.env.PROSPECT_BROWSER||'chrome'}={}){
 let browser=null,context=null,starting=null;
 const start=async()=>{
  if(context)return context;
  return starting||=(async()=>{
   browser=await chromium.launch({channel,headless:true});
   context=await browser.newContext({locale:'he-IL',viewport:{width:1366,height:900}});
   // Images, video and fonts are not needed to count results; skipping them keeps each search light for the store.
   await context.route('**/*',r=>BLOCK_TYPES.has(r.request().resourceType())?r.abort():r.continue());
   browser.on('disconnected',()=>{browser=context=starting=null;});
   return context;
  })().catch(e=>{starting=null;throw e;});
 };
 // A Chrome that hung (after the Mac slept, say) would stall every later audit until its overall timeout. Each page gets
 // a hard deadline; past it the browser is closed, and the next page starts a fresh one.
 async function get(url){
  let timer;
  try{return await Promise.race([read(url),new Promise((_,fail)=>{timer=setTimeout(()=>fail(Error('הדפדפן לא הגיב')),timeoutMs+idleMs+settleMs+20000);})]);}
  catch(e){if(/לא הגיב/.test(e.message))get.close();throw e;}
  finally{clearTimeout(timer);}
 }
 async function read(url){
  const ctx=await start(),page=await ctx.newPage();
  try{
   const res=await page.goto(url,{waitUntil:'domcontentloaded',timeout:timeoutMs});
   // Search vendors fetch results after load; wait for the network to go quiet, but never long.
   await page.waitForLoadState('networkidle',{timeout:idleMs}).catch(()=>{});
   await page.waitForTimeout(settleMs);
   const text=await page.content(),status=res?.status()??0;
   // Judged on what the visitor sees, not the markup: many stores load reCAPTCHA scripts for their forms.
   const seen=await page.evaluate(()=>document.title+' '+(document.body?.innerText||'').slice(0,3000)).catch(()=>'');
   const blocked=[403,429,503].includes(status)||seen.length<3500&&CHALLENGE.test(seen);
   return {status,url:page.url(),text,blocked,rendered:true};
  }finally{await page.close().catch(()=>{});}
 }
 get.close=async()=>{const b=browser;browser=context=starting=null;await b?.close().catch(()=>{});};
 return get;
}
