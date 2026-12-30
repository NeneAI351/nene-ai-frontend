const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),crypto=require('node:crypto'),{JSDOM}=require('jsdom');
const A='11111111-1111-4111-8111-111111111111',ID='22222222-2222-4222-8222-222222222222',RID='33333333-3333-4333-8333-333333333333',SHA='a'.repeat(64);
const logic=fs.readFileSync(__dirname+'/../normal-download.js','utf8');
const flush=()=>new Promise(r=>setImmediate(r));
function front({status='saved',consent=true,enabled=true,other=false}={}){
 const dom=new JSDOM('<p id="status"></p>',{url:'https://neneai.app/',runScripts:'outside-only'}),w=dom.window,actions=[];
 let user=A;w.neneAuthGetUserId=async()=>user;w.confirm=()=>consent;
 w.NENEStorageApi={request:async(_owner,path,options)=>{actions.push([path,options]);if(path.endsWith('/status'))return {device_retention_enabled:enabled,recovery_days:4};return {state:'scheduled',delete_after:'2027-01-03T04:00:00Z'};}};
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
