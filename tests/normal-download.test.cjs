const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),{JSDOM}=require('jsdom');
const A='11111111-1111-4111-8111-111111111111',ID='22222222-2222-4222-8222-222222222222',RID='33333333-3333-4333-8333-333333333333',SHA='a'.repeat(64);
const logic=fs.readFileSync(__dirname+'/../normal-download.js','utf8');
function front({status='saved',other=false,location='gallery-videos'}={}){
 const dom=new JSDOM('<p id="status"></p>',{url:'https://neneai.app/',runScripts:'outside-only'}),w=dom.window;
 let user=A;w.neneAuthGetUserId=async()=>user;w.NENEStorageApi={request:async()=>{throw Error('An ordinary download must never call cloud storage.');}};
 w.neneSaveVerified=async()=>{if(other)user=ID;return {status,id:RID,size:4,sha256:SHA,location};};
 w.eval(logic);return {w,dom,status:w.document.querySelector('#status'),args:{owner:A,id:ID,blob:new Blob([new Uint8Array(4)],{type:'video/mp4'}),url:'blob:https://neneai.app/fixture',filename:'NENE-AI-fixture.mp4',status:w.document.querySelector('#status')}};
}
test('verified downloads show the actual Gallery album, without expiry or other storage actions',async()=>{
 for(const [kind,location,folder] of [['video','gallery-videos','Movies'],['photo','gallery-pictures','Pictures']]){
  const t=front({location});try{
   assert.equal(await t.w.NENENormalDownload.verifiedAndroid({...t.args,kind}),true);
   assert.match(t.status.textContent,/Gallery → NENE AI/);
   assert.ok(t.status.textContent.includes('Files → '+folder+' → NENE AI'));
   assert.doesNotMatch(t.status.textContent,/expiry|recovery until/i);
  }finally{t.dom.window.close();}
 }
});
test('cancelled or failed save and changed account cannot be reported as successful',async()=>{
 for(const options of [{status:'cancelled'},{status:'failed'},{other:true}]){
  const t=front(options);try{assert.equal(await t.w.NENENormalDownload.verifiedAndroid(t.args),true);assert.doesNotMatch(t.status.textContent,/Download complete/);}finally{t.dom.window.close();}
 }
});
test('old builds remain usable through existing fallback',async()=>{
 const t=front();try{delete t.w.neneSaveVerified;assert.equal(await t.w.NENENormalDownload.verifiedAndroid(t.args),false);}finally{t.dom.window.close();}
});
test('photo download refreshes expired link, saves JPG correctly, and does not schedule removal',async()=>{
 const t=front();try{
  let requests=0,urls=0,savedName;t.w.fetch=async()=>++requests===1?new Response('',{status:403}):new Response(new Uint8Array([1,2,3,4]),{headers:{'content-type':'image/jpeg','content-length':'4'}});
  t.w.URL.createObjectURL=()=> 'blob:https://neneai.app/photo';t.w.URL.revokeObjectURL=()=>{};
  t.w.neneSaveVerified=async(_,name)=>{savedName=name;return {status:'saved',id:RID,size:4,sha256:SHA,location:'gallery-pictures'};};
  await t.w.NENENormalDownload.normalMedia({owner:A,id:ID,kind:'photo',status:t.status,getUrl:async()=>{urls++;return 'https://media.invalid/photo';}});
  assert.equal(urls,2);assert.equal(requests,2);assert.ok(savedName.endsWith('.jpg'));assert.match(t.status.textContent,/Gallery → NENE AI/);
 }finally{t.dom.window.close();}
});
test('partial or incorrect photo response never starts native download',async()=>{
 for(const [code,mime] of [[206,'image/png'],[200,'text/html']]){
  const t=front();try{let saves=0;t.w.neneSaveVerified=async()=>{saves++;};t.w.fetch=async()=>new Response(new Uint8Array([1,2,3,4]),{status:code,headers:{'content-type':mime}});
   await assert.rejects(t.w.NENENormalDownload.normalMedia({owner:A,id:ID,kind:'photo',status:t.status,getUrl:async()=> 'https://media.invalid/photo'}));assert.equal(saves,0);
  }finally{t.dom.window.close();}
 }
});
