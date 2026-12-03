const {JSDOM}=require('jsdom');
const assert=require('node:assert/strict');
(async()=>{
 const {window:w}=new JSDOM('<div id="screen"></div>',{url:'https://example.org',runScripts:'outside-only'});
 w.neneAuthGetAccessToken=()=> 'test';
 w.neneAuthGetUserId=()=> 'test';
 w.NENE_DIRECTOR_CONFIG={backendUrl:'https://example.org'};
 w.setNav=()=>{};
 const calls=[], replies=[{available:true},{quote_id:'a',credit_cost:10},410,{quote_id:'b',credit_cost:11},{id:'b',image_url:'https://example.org/result'}];
 w.fetch=async(url,opts)=>{
  calls.push(url.pathname.split('/').pop());
  const data=replies.shift();
  return {ok:data!==410,status:data===410?410:200,json:async()=>data};
 };
 w.eval(require('node:fs').readFileSync('photo-design.js','utf8'));
 await w.neneOpenPhotoDesign();
 const form=w.document.querySelector('form');
 Object.defineProperty(form.querySelector('input'),'files',{value:[new w.File(['test'],'test.png',{type:'image/png'})]});
 form.querySelector('textarea').value='Change the background to blue';
 const submit=()=>form.onsubmit(new w.Event('submit'));
 await submit(); await submit();
 assert.match(form.textContent,/Review credit cost/);
 await submit();
 assert.deepEqual(calls,['availability','quote','edits','quote']);
 assert.match(form.textContent,/11 paid credits/);
 await submit();
 assert.match(w.document.body.textContent,/Done\. Your edited photo/);
 w.close();
})().catch(e=>{console.error(e);process.exitCode=1});
