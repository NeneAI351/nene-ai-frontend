const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),{JSDOM}=require('jsdom');
const owner='11111111-1111-4111-8111-111111111111',video='22222222-2222-4222-8222-222222222222',receipt='33333333-3333-4333-8333-333333333333';
const token=(tag,id=owner)=>({access_token:'x.'+Buffer.from(JSON.stringify({sub:id,tag})).toString('base64url')+'.test',user:{id,user_metadata:{}}});
const response=(status,body)=>({ok:status===200,status,json:async()=>body});
async function fixture(t,{enabled=true,refreshFails=false,switchOwner=false,writeFails=false}={}){
 const dom=new JSDOM('<p id="status"></p>',{url:'https://test.example/',runScripts:'outside-only'});t.after(()=>dom.window.close());
 const w=dom.window,old=token('old'),fresh=token('fresh'),calls=[];let session=null,callback,refreshCount=0,signouts=0,saveCount=0,prompts=0;
 w.NENE_AUTH_CONFIG={supabaseUrl:'https://auth.example',supabaseAnonKey:'public-test-configuration'};w.NENE_DIRECTOR_CONFIG={backendUrl:'https://api.example'};
 w.supabase={createClient:()=>({auth:{onAuthStateChange:fn=>{callback=fn;return {data:{subscription:{}}};},getSession:async()=>({data:{session},error:null}),refreshSession:async()=>{refreshCount++;if(refreshFails)return {error:new Error('refresh refused'),data:{session:null}};session=switchOwner?token('other',video):fresh;callback('TOKEN_REFRESHED',session);return {data:{session},error:null};},signOut:async()=>{signouts++;session=null;}}})};
 w.fetch=async(url,o)=>{const path=new URL(url).pathname,auth=o.headers.Authorization;calls.push({path,method:o.method,auth,body:o.body});if(path==='/api/account/agreement')return response(auth==='Bearer '+old.access_token?401:200,{accepted:true});
 if(path.endsWith('/status'))return response(200,{device_retention_enabled:enabled,recovery_days:4});
 if(path.includes('/eligible/'))return response(200,{eligible:true});
 if(path.endsWith('/device-only'))return response(writeFails?401:200,writeFails?{detail:'Storage session expired'}:{state:'scheduled',delete_after:'2027-01-04T00:00:00Z'});
 throw Error('Unexpected request: '+path);};
 w.confirm=()=>{prompts++;return true;};w.neneSaveVerified=async()=>{saveCount++;return {status:'saved',id:receipt,size:4,sha256:'a'.repeat(64),location:'gallery-videos'};};
 for(const f of ['account-setup.js','auth.js','storage-api.js','normal-download.js'])w.eval(fs.readFileSync(f,'utf8'));
 await new Promise(r=>setTimeout(r,10));session=old;callback('TOKEN_REFRESHED',session);
 const status=w.document.querySelector('#status'),args={owner,id:video,kind:'video',blob:new Blob([new Uint8Array(4)],{type:'video/mp4'}),url:'blob:https://test.example/file',filename:'NENE-AI-test.mp4',status};
 return {w,args,calls,status,fresh,counts:()=>({refreshCount,signouts,saveCount,prompts})};
}
test('verified Gallery save uses recovered same-owner session for every retention request',async t=>{
 const f=await fixture(t);assert.equal(await f.w.NENENormalDownload.verifiedAndroid(f.args),true);
 const agreement=f.calls.filter(c=>c.path==='/api/account/agreement'),storage=f.calls.filter(c=>c.path.includes('/storage/'));
 assert.equal(agreement.length,2);assert.equal(agreement.every(c=>c.method==='GET'),true);
 assert.ok(storage.length>=3);assert.equal(storage.every(c=>c.auth==='Bearer '+f.fresh.access_token),true);
 assert.equal(storage.filter(c=>c.method==='POST'&&c.path.endsWith('/device-only')).length,1);
 assert.match(f.status.textContent,/Online recovery until/);assert.deepEqual(f.counts(),{refreshCount:1,signouts:0,saveCount:1,prompts:1});
});
test('disabled storage policy still permits Gallery save after account recovery without writing expiry',async t=>{
 const f=await fixture(t,{enabled:false});await f.w.NENENormalDownload.verifiedAndroid(f.args);
 assert.equal(f.calls.filter(c=>c.method==='POST').length,0);assert.deepEqual(f.counts(),{refreshCount:1,signouts:0,saveCount:1,prompts:0});
});
test('refused session refresh or account switch preserves local save and never schedules expiry',async t=>{
 for(const cfg of [{refreshFails:true},{switchOwner:true}]){
  const f=await fixture(t,cfg);await f.w.NENENormalDownload.verifiedAndroid(f.args);
  assert.equal(f.calls.filter(c=>c.method==='POST'||c.path.includes('/storage/')).length,0);assert.equal(f.counts().saveCount,1);assert.equal(f.counts().prompts,0);assert.equal(f.counts().signouts,0);
 }
});
test('rejected expiry confirmation is never replayed; local copy stays saved',async t=>{
 const f=await fixture(t,{writeFails:true});await f.w.NENENormalDownload.verifiedAndroid(f.args);
 assert.equal(f.calls.filter(c=>c.method==='POST').length,1);assert.equal(f.counts().refreshCount,1);
 assert.match(f.status.textContent,/Online expiry was not confirmed/);assert.equal(f.counts().saveCount,1);
});
