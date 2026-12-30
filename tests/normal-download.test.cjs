const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),crypto=require('node:crypto'),{JSDOM}=require('jsdom');
const A='11111111-1111-4111-8111-111111111111',ID='22222222-2222-4222-8222-222222222222',RID='33333333-3333-4333-8333-333333333333',SHA='a'.repeat(64);
const logic=fs.readFileSync(__dirname+'/../normal-download.js','utf8');
const flush=()=>new Promise(r=>setImmediate(r));
function front({status='saved',consent=true,enabled=true,other=false}={}){
 const dom=new JSDOM('<p id="status"></p>',{url:'https://neneai.app/',runScripts:'outside-only'}),w=dom.window,actions=[];
 let user=A;w.neneAuthGetUserId=async()=>user;w.confirm=()=>consent;
 w.NENEStorageApi={request:async(_owner,path,options)=>{actions.push([path,options]);if(path.endsWith('/status'))return {device_retention_enabled:enabled,recovery_days:4};return {state:'scheduled',delete_after:'2027-01-03T04:00:00Z'};}};
 w.neneSaveVerified=async()=>{if(other)user=ID;return {status,id:RID,size:4,sha256:SHA,location:'gallery-videos'};};
 w.eval(logic);return {w,actions,dom,status:w.document.querySelector('#status'),args:{owner:A,id:ID,blob:new Blob([new Uint8Array(4)],{type:'video/mp4'}),url:'blob:https://neneai.app/fixture',filename:'NENE-AI-fixture.mp4',status:w.document.querySelector('#status')}};
}
test('verified normal video download starts four-day recovery only after consent',async()=>{
 const t=front();try{assert.equal(await t.w.NENENormalDownload.verifiedAndroid(t.args),true);const calls=t.actions.filter(([p])=>p.endsWith('device-only'));assert.equal(calls.length,1);assert.equal(calls[0][1].body.policy_version,'download-only-4d-v1');assert.equal(calls[0][1].body.download_receipt_id,RID);assert.equal(calls[0][1].body.size,4);assert.match(t.status.textContent,/Gallery → NENE AI/);assert.match(t.status.textContent,/Online recovery until/);}finally{t.dom.window.close();}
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
  t.w.neneSaveVerified=async(_,name)=>{savedName=name;return {status:'saved',id:RID,size:4,sha256:SHA,location:'gallery-pictures'};};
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


test('gallery destination is accurate for each media kind without claiming online expiry',async()=>{
 for(const [kind,location,folder] of [['video','gallery-videos','Movies'],['photo','gallery-pictures','Pictures']]){
  const t=front({enabled:false});try{
   t.w.neneSaveVerified=async()=>({status:'saved',id:RID,size:4,sha256:SHA,location});
   await t.w.NENENormalDownload.verifiedAndroid({...t.args,kind});
   assert.match(t.status.textContent,/Gallery → NENE AI/);
   assert.ok(t.status.textContent.includes('Files → '+folder+' → NENE AI'));
   assert.equal(t.actions.filter(([p])=>p.endsWith('device-only')).length,0);
  }finally{t.dom.window.close();}
 }
});
