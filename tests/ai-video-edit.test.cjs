const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),{JSDOM}=require('jsdom'),{webcrypto}=require('node:crypto');
const OWNER='11111111-1111-4111-8111-111111111111',ASSET='22222222-2222-4222-8222-222222222222',JOB='33333333-3333-4333-8333-333333333333';
const tick=()=>new Promise(r=>setTimeout(r,15));
async function ui(opts={}){
 const w=new JSDOM('<div id="screen"></div>',{runScripts:'outside-only',url:'https://app.test',pretendToBeVisual:true}).window;
 const calls=[],destinations=[],scrolls=[];let user=OWNER,confirmation=true,paid=opts.paid??500,status=opts.status||'succeeded',failSubmit=opts.failSubmit||false,ready;const local=new Map(),sectionCalls=[];
 Object.defineProperty(w,'crypto',{value:webcrypto});w.URL.createObjectURL=()=> 'blob:test';w.URL.revokeObjectURL=()=>{};
 w.NENE_DIRECTOR_CONFIG={backendUrl:'https://api.test'};w.neneAuthGetUserId=async()=>user;
 w.neneAuthGetAccessToken=async()=> 'header.'+Buffer.from(JSON.stringify({sub:user})).toString('base64url')+'.signature';
 w.neneRequireAccount=async()=>true;w.setNav=()=>{};w.neneOpenMediaEditing=()=>{};w.renderCreations=category=>destinations.push(category);w.HTMLElement.prototype.scrollIntoView=function(){scrolls.push(this.className)};w.confirm=()=>confirmation;
 Object.defineProperty(w.document,'currentScript',{value:{src:'https://app.test/ai-video-section.js'},configurable:true});w.eval(fs.readFileSync('ai-video-section.js','utf8'));
 const model=w.NENEAISection;w.NENEAISection={...model,extract:async(original,range)=>{sectionCalls.push({kind:'extract',size:original.size,range});return new w.Blob(['clip'],{type:'video/mp4'});},replace:async(original,edited,range,width,height)=>{sectionCalls.push({kind:'replace',size:original.size,range,width,height});if(opts.failRebuild)throw Error('Local assembly interrupted.');return new w.Blob(['complete film'],{type:'video/mp4'});}};
 w.NENEEditorStore={get:async(owner,id)=>local.get(owner+id),put:async(owner,id,data)=>{local.set(owner+id,data);return data;},remove:async(owner,id)=>local.delete(owner+id)};
 if(!opts.noAssistant){w.eval(fs.readFileSync('creation-assistant.js','utf8'));const helper=w.neneCreationReady;w.neneCreationReady=(box,text,category,owner)=>{ready={text,category,owner};helper(box,text,category,owner);};}
 w.fetch=async(url,o)=>{let path=new URL(url).pathname;calls.push({path,method:o.method||'GET',body:o.body,key:o.headers?.['Idempotency-Key']});
  if(path.endsWith('/options'))return response({available:opts.available!==false,durations:[6,8,10],max_bytes:32000000,prices:{6:100,8:140,10:170}});
  if(path==='/api/wallet/paid')return response({paid_available_credits:String(paid),...(opts.edit!==undefined?{ai_video_edit_available_credits:String(opts.edit)}:{}),free_generation:false});
  if(path.endsWith('/source'))return response({source_video_id:ASSET,private:true,duration:6});
  if(path==='/api/ai-video-edit/generations'){if(failSubmit){failSubmit=false;throw Error('connection interrupted');}return response({generation_id:JOB});}
  if(path==='/api/generations/'+JOB)return response({generation:{status}});
  if(path==='/api/generations/'+JOB+'/media-url')return response({url:'https://private.test/edited.mp4'});
  if(path==='/edited.mp4')return {ok:true,blob:async()=>new w.Blob(['edited clip'],{type:'video/mp4'})};
  throw Error('Unexpected '+path);};
 function response(data,code=200){return {ok:code<400,status:code,json:async()=>data};}
 w.eval(fs.readFileSync('ai-video-edit.js','utf8'));await w.neneOpenAiVideoEdit();
 const button=s=>[...w.document.querySelectorAll('button')].find(x=>x.textContent.includes(s));
 async function choose(total=6){let f=w.document.querySelector('input[type=file]');Object.defineProperty(f,'files',{value:[new w.File(['test'],'source.mp4',{type:'video/mp4'})]});f.onchange();let p=w.document.querySelector('video');Object.defineProperty(p,'duration',{value:total});Object.defineProperty(p,'videoWidth',{value:640});Object.defineProperty(p,'videoHeight',{value:480});p.onloadedmetadata();let prompt=w.document.querySelector('textarea');prompt.value='Change red to blue';prompt.oninput();}
 return {w,calls,choose,button,ready:()=>ready,local,sectionCalls,destinations,scrolls,deny:()=>confirmation=false,change:()=>user='44444444-4444-4444-8444-444444444444'};
}
test('upload & prompt screen reviews price first; confirm uploads exact video, submits once and directs to My Creations',async()=>{const t=await ui();await t.choose();await tick();assert.equal(t.calls.length,2);await t.button('Review edit price').onclick();assert.equal(t.calls.filter(x=>x.method==='POST').length,0);assert.match(t.button('Confirm 100').textContent,/100 credits/);await t.button('Confirm 100').onclick();await tick();assert.equal(t.calls.filter(x=>x.method==='POST').length,2);const job=t.calls.find(x=>x.path.endsWith('/generations')&&x.method==='POST');assert.equal(JSON.parse(job.body).prompt,'Change red to blue');assert.ok(job.key);assert.equal(t.ready().category,'videos');assert.equal(t.ready().owner,OWNER);assert.ok(t.w.localStorage.getItem('nene_video_edit_jobs_v1:'+OWNER).includes(JOB));t.w.close();});
test('insufficient credits blocks file upload and generation',async()=>{const t=await ui({paid:20});await t.choose();await t.button('Review edit price').onclick();assert.equal(t.calls.filter(x=>x.method==='POST').length,0);assert.match(t.w.document.body.textContent,/requires 100 eligible credits/);t.w.close();});
test('declining confirmation sends no upload or generation',async()=>{const t=await ui();await t.choose();await t.button('Review edit price').onclick();t.deny();await t.button('Confirm 100').onclick();assert.equal(t.calls.filter(x=>x.method==='POST').length,0);t.w.close();});
test('ambiguous submission can resume using the exact same key and same uploaded asset',async()=>{const t=await ui({failSubmit:true});await t.choose();await t.button('Review edit price').onclick();await t.button('Confirm 100').onclick();assert.ok(t.w.localStorage.getItem('nene_ai_video_edit_pending:'+OWNER));await t.button('Resume the same edit').onclick();await tick();let posts=t.calls.filter(x=>x.method==='POST');assert.equal(posts.filter(x=>x.path.endsWith('/source')).length,1);let jobs=posts.filter(x=>x.path.endsWith('/generations'));assert.equal(jobs.length,2);assert.equal(jobs[0].key,jobs[1].key);assert.equal(jobs[0].body,jobs[1].body);assert.equal(t.w.localStorage.getItem('nene_ai_video_edit_pending:'+OWNER),null);t.w.close();});
test('feature disabled does not expose a creation form',async()=>{const t=await ui({available:false});assert.equal(t.w.document.querySelector('textarea'),null);assert.match(t.w.document.body.textContent,/currently unavailable/);t.w.close();});
test('account change prevents quote/submit of selected video',async()=>{const t=await ui();await t.choose();await t.button('Review edit price').onclick();t.change();await t.button('Confirm 100').onclick();assert.equal(t.calls.filter(x=>x.method==='POST').length,0);t.w.close();});

test('editing the middle of five-minute film uploads only six seconds and locally builds complete film without another charge',async()=>{
 const t=await ui();await t.choose(300);
 const start=t.w.document.querySelector('[aria-label="Start time"]'),end=t.w.document.querySelector('[aria-label="End time"]');
 start.value='02:15';end.value='02:21';start.onchange();end.onchange();
 await t.button('Review edit price').onclick();await t.button('Confirm 100').onclick();await tick();await tick();
 assert.equal(t.sectionCalls[0].kind,'extract');assert.equal(t.sectionCalls[0].range.start,135);assert.equal(t.sectionCalls[0].range.end,141);
 const upload=t.calls.find(x=>x.path.endsWith('/source'));assert.equal(upload.body.get('file').size,4);assert.equal(upload.body.get('duration'),'6');
 assert.equal(t.sectionCalls[1].kind,'replace');assert.equal(t.sectionCalls[1].range.total,300);
 assert.equal(t.calls.filter(x=>x.method==='POST').length,2);assert.ok(t.local.get(OWNER+'ai-section-full:'+JOB).blob.size);assert.equal(t.ready().category,'edits');
 t.w.close();
});
test('invalid selection rejects price review before uploading or spending',async()=>{
 const t=await ui();await t.choose(300);
 const start=t.w.document.querySelector('[aria-label="Start time"]'),end=t.w.document.querySelector('[aria-label="End time"]');
 start.value='02:15';end.value='02:45';start.onchange();end.onchange();
 await t.button('Review edit price').onclick();await tick();assert.equal(t.calls.length,2);assert.match(t.w.document.body.textContent,/Select an edit from 1 to 10 seconds/);t.w.close();
});

test('dedicated edit credits allow price review when general paid balance is zero',async()=>{const t=await ui({paid:0,edit:100});await t.choose();await t.button('Review edit price').onclick();assert.ok(t.button('Confirm 100'));assert.equal(t.calls.filter(x=>x.method==='POST').length,0);t.w.close();});
test('explicit zero edit allowance never falls back to paid display',async()=>{const t=await ui({paid:500,edit:0});await t.choose();await t.button('Review edit price').onclick();assert.match(t.w.document.body.textContent,/requires 100 eligible credits/);assert.equal(t.calls.filter(x=>x.method==='POST').length,0);t.w.close();});

test('AI Video Edit displays dedicated allowance immediately, even if paid balance is zero',async()=>{const t=await ui({paid:0,edit:142});await tick();assert.match(t.w.document.body.textContent,/AI Video Edit credits: 142/);assert.equal(t.calls.filter(x=>x.method==='POST').length,0);t.w.close();});

test('AI guide appears beside creation controls and opens the exact saved short-video category',async()=>{
 const t=await ui();const d=t.w.document,status=d.querySelector('.ai-edit-assistant');
 assert.equal(status.parentElement.className,'ai-edit-form');assert.equal(status.querySelector('.creation-guide').dataset.phase,'help');
 assert.equal(status.nextElementSibling.className,'ai-edit-library-links');
 await t.choose();await t.button('Review edit price').onclick();await t.button('Confirm 100').onclick();await tick();
 assert.equal(status.querySelector('.creation-guide').dataset.phase,'done');
 assert.equal(status.querySelector('[data-creation-destination]').dataset.creationDestination,'videos');
 assert.equal(status.querySelector('button').textContent,'Open in My Creations');
 assert.ok(t.scrolls.includes('notice ai-edit-assistant'));
 status.querySelector('button').click();await tick();assert.deepEqual(t.destinations,['videos']);
 assert.equal(t.calls.filter(x=>x.method==='POST').length,2);t.w.close();
});
test('full rebuilt film assistant opens Video edits; local failure opens saved section and offers free retry',async()=>{
 for(const failRebuild of [false,true]){
  const t=await ui({failRebuild});await t.choose(300);await t.button('Review edit price').onclick();
  await t.button('Confirm 100').onclick();await tick();await tick();
  const status=t.w.document.querySelector('.ai-edit-assistant');
  assert.equal(status.querySelector('.creation-guide').dataset.phase,failRebuild?'recovery':'done');
  assert.equal(status.querySelector('button').dataset.creationDestination,failRebuild?'videos':'edits');
 if(!failRebuild)assert.equal(status.querySelector('button').textContent,'Open in My Creations');
  if(failRebuild){assert.ok(t.button('Retry full video for free'));assert.equal(t.local.has(OWNER+'ai-section-full:'+JOB),false);}
  status.querySelector('button').click();await tick();assert.deepEqual(t.destinations,[failRebuild?'videos':'edits']);
  assert.equal(t.calls.filter(x=>x.method==='POST').length,2);t.w.close();
 }
});
test('saved-result fallback works if the old app is missing the assistant script; changed account cannot navigate',async()=>{
 const t=await ui({noAssistant:true});await t.choose();await t.button('Review edit price').onclick();await t.button('Confirm 100').onclick();await tick();
 const b=t.w.document.querySelector('.ai-edit-assistant button');assert.ok(b);t.change();await b.onclick();assert.deepEqual(t.destinations,[]);t.w.close();
});
