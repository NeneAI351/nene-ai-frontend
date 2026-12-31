const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),crypto=require('node:crypto'),{JSDOM}=require('jsdom');
const A='11111111-1111-4111-8111-111111111111',ID='22222222-2222-4222-8222-222222222222',RID='33333333-3333-4333-8333-333333333333',SHA='a'.repeat(64);
const logic=fs.readFileSync(__dirname+'/../normal-download.js','utf8');
const flush=()=>new Promise(r=>setImmediate(r));
function front({status='saved',consent=true,enabled=true,other=false}={}){
 const dom=new JSDOM('<p id="status"></p>',{url:'https://neneai.app/',runScripts:'outside-only'}),w=dom.window,actions=[];
 let user=A;w.neneAuthGetUserId=async()=>user;w.confirm=()=>consent;
 w.NENEStorageApi={request:async(_owner,path,options)=>{actions.push([path,options]);if(path.endsWith('/status'))return {device_retention_enabled:enabled,recovery_days:4};if(path.includes('/eligible/'))return {eligible:true};return {state:'scheduled',delete_after:'2027-01-03T04:00:00Z'};}};
 w.neneSaveVerified=async()=>{if(other)user=ID;return {status,id:RID,size:4,sha256:SHA,location:'Downloads'};};
 w.eval(logic);return {w,actions,dom,status:w.document.querySelector('#status'),args:{owner:A,id:ID,blob:new Blob([new Uint8Array(4)],{type:'video/mp4'}),url:'blob:https://neneai.app/fixture',filename:'NENE-AI-fixture.mp4',status:w.document.querySelector('#status')}};
}
test('verified normal video download starts four-day recovery only after consent',async()=>{
 const t=front();try{assert.equal(await t.w.NENENormalDownload.verifiedAndroid(t.args),true);const calls=t.actions.filter(([p])=>p.endsWith('device-only'));assert.equal(calls.length,1);assert.equal(calls[0][1].body.policy_version,'download-only-4d-v1');assert.equal(calls[0][1].body.download_receipt_id,RID);assert.equal(calls[0][1].body.size,4);assert.match(t.status.textContent,/Online recovery until/);}finally{t.dom.window.close();}
});
test('cancelled, failed, denied consent, disabled policy and switched account never schedule',async()=>{
 for(const options of [{status:'cancelled'},{status:'failed'},{consent:false},{enabled:false},{other:true}]){
  const t=front(options);try{await t.w.NENENormalDownload.verifiedAndroid(t.args);assert.equal(t.actions.filter(([p])=>p.endsWith('device-only')).length,0,JSON.stringify(options));}finally{t.dom.window.close();}
 }
});
test('old Android and website without verified receipt never claim a completed save',async()=>{
 const t=front();try{delete t.w.neneSaveVerified;assert.equal(await t.w.NENENormalDownload.verifiedAndroid(t.args),false);assert.equal(t.actions.length,0);}finally{t.dom.window.close();}
});
test('photo download refreshes expired link, saves JPG correctly and applies four-day photo policy only',async()=>{
 const t=front();try{
  let requests=0,urls=0,savedName;
  t.w.fetch=async()=>++requests===1?new Response('',{status:403}):new Response(new Uint8Array([1,2,3,4]),{headers:{'content-type':'image/jpeg','content-length':'4'}});
  t.w.URL.createObjectURL=()=> 'blob:https://neneai.app/photo';t.w.URL.revokeObjectURL=()=>{};
  t.w.neneSaveVerified=async(_,name)=>{savedName=name;return {status:'saved',id:RID,size:4,sha256:SHA,location:'Downloads'};};
  await t.w.NENENormalDownload.normalMedia({owner:A,id:ID,kind:'photo',status:t.status,getUrl:async()=>{urls++;return 'https://media.invalid/photo';}});
  assert.equal(urls,2);assert.equal(requests,2);assert.ok(savedName.endsWith('.jpg'));
  const calls=t.actions.filter(([p])=>p.endsWith('device-only'));assert.equal(calls.length,1);assert.equal(calls[0][1].body.kind,'photo');
  assert.equal(calls[0][1].body.policy_version,'download-only-4d-v1');
 }finally{t.dom.window.close();}
});
test('partial or incorrect photo response never starts native download or expiry',async()=>{
 for(const [code,mime] of [[206,'image/png'],[200,'text/html']]){
  const t=front();try{let saves=0;t.w.neneSaveVerified=async()=>{saves++;};t.w.fetch=async()=>new Response(new Uint8Array([1,2,3,4]),{status:code,headers:{'content-type':mime}});
   await assert.rejects(t.w.NENENormalDownload.normalMedia({owner:A,id:ID,kind:'photo',status:t.status,getUrl:async()=> 'https://media.invalid/photo'}));
   assert.equal(saves,0);assert.equal(t.actions.length,0);
  }finally{t.dom.window.close();}
 }
});
test('voice is never scheduled, even if a verified receipt and consent exist',async()=>{
 const t=front();try{
  await t.w.NENENormalDownload.verifiedAndroid({...t.args,kind:'voice'});
  assert.equal(t.actions.filter(([p])=>p.endsWith('device-only')).length,0);
 }finally{t.dom.window.close();}
});
test('failed server verification preserves the download and no expiry is announced',async()=>{
 const t=front();try{
  t.w.NENEStorageApi.request=async(_owner,path)=>{if(path.endsWith('/status'))return {device_retention_enabled:true,recovery_days:4};if(path.includes('/eligible/'))return {eligible:true};throw Error('mismatch');};
  await t.w.NENENormalDownload.verifiedAndroid(t.args);
  assert.match(t.status.textContent,/Online expiry was not confirmed/);
 }finally{t.dom.window.close();}
});
test('cancel online expiry leaves downloaded file untouched',async()=>{
 const t=front();try{
  const original=t.w.NENEStorageApi.request;
  t.w.NENEStorageApi.request=async(owner,path,options)=>{
   if(path.endsWith('/cancel-expiry')){t.actions.push([path,options]);return {state:'cancelled'};}
   return original(owner,path,options);
  };
  await t.w.NENENormalDownload.verifiedAndroid(t.args);
  const cancel=Array.from(t.w.document.querySelectorAll('button')).find(b=>b.textContent==='Keep online copy');
  assert.ok(cancel);cancel.click();await flush();
  assert.match(t.w.document.body.textContent,/Online copy kept/);
  assert.equal(t.actions.filter(([p])=>p.endsWith('cancel-expiry')).length,1);
 }finally{t.dom.window.close();}
});
test('Gallery receipt uses native destination and no extra prompt for disabled expiry',async()=>{
 const t=front({enabled:false});try{
  t.w.neneSaveVerified=async()=>({status:'saved',id:RID,size:4,sha256:SHA,location:'gallery-videos'});
  await t.w.NENENormalDownload.verifiedAndroid(t.args);
  assert.match(t.status.textContent,/Gallery → NENE AI/);
  assert.equal(t.actions.filter(([p])=>p.endsWith('device-only')).length,0);
 }finally{t.dom.window.close();}
});

test('old, excluded or protected file is saved, but never prompts or schedules',async()=>{
 const t=front();try{let prompts=0;t.w.confirm=()=>{prompts++;return true;};t.w.NENEStorageApi.request=async(_owner,path)=>path.endsWith('/status')?{device_retention_enabled:true,recovery_days:4}:{eligible:false};
 await t.w.NENENormalDownload.verifiedAndroid(t.args);assert.equal(prompts,0);assert.match(t.status.textContent,/Download complete/);
 }finally{t.dom.window.close();}
});
test('partial AI-edit recovery never schedules cloud expiry',async()=>{
 const t=front();try{await t.w.NENENormalDownload.verifiedAndroid({...t.args,retention:false});assert.equal(t.actions.length,0);assert.match(t.status.textContent,/Download complete/);}finally{t.dom.window.close();}
});
