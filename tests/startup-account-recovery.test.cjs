const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),{JSDOM}=require('jsdom');
const source=path=>fs.readFileSync(__dirname+'/../'+path,'utf8');
const USER='11111111-1111-4111-8111-111111111111',OTHER='22222222-2222-4222-8222-222222222222';
const token=id=>'x.'+Buffer.from(JSON.stringify({sub:id,email:'private@example.invalid'})).toString('base64url')+'.x';
const tick=()=>new Promise(resolve=>setImmediate(resolve));
test('wallet displays verified server balance even while separate account setup endpoint is temporarily unreachable',async()=>{
 const dom=new JSDOM('<span id="profilePaidBalance"></span>',{url:'https://nene.test',runScripts:'outside-only'}),w=dom.window;
 try{
  let gate=0,calls=0;
  w.NENE_DIRECTOR_CONFIG={backendUrl:'https://api.test'};
  w.neneAuthGetAccessToken=async()=>{gate++;throw Error('Agreement temporarily unreachable');};
  w.neneAuthGetAccountToken=async()=>token(USER);
  w.fetch=async(url,options)=>{calls++;assert.equal(url,'https://api.test/api/wallet/paid');assert.equal(options.headers.Authorization,'Bearer '+token(USER));return {ok:true,json:async()=>({video_available_credits:710,free_generation:false})};};
  w.eval(source('paid-access.js'));await tick();await tick();
  assert.equal(w.NENE_PAID_WALLET,710);assert.equal(gate,0);assert.equal(calls,1);
  assert.match(w.document.querySelector('#profilePaidBalance').textContent,/710/);
 }finally{dom.window.close();}
});
test('wallet coalesces same-session reads but never restores old account balance after sign-out',async()=>{
 const dom=new JSDOM('<span id="profilePaidBalance"></span>',{url:'https://nene.test',runScripts:'outside-only'}),w=dom.window;
 try{
  let owner=USER,resolveFetch,calls=0;
  w.NENE_DIRECTOR_CONFIG={backendUrl:'https://api.test'};
  w.neneAuthGetAccountToken=async()=>owner?token(owner):null;
  w.fetch=async()=>{calls++;return new Promise(r=>resolveFetch=r);};
  w.eval(source('paid-access.js'));await tick();
  const duplicate=w.neneRefreshPaidWallet();await tick();assert.equal(calls,1);
  owner=null;w.dispatchEvent(new w.Event('nene-auth-changed'));await tick();
  resolveFetch({ok:true,json:async()=>({video_available_credits:99999,free_generation:false})});
  await duplicate;await tick();
  assert.equal(w.NENE_PAID_WALLET,null);assert.match(w.document.querySelector('#profilePaidBalance').textContent,/unavailable/);
 }finally{dom.window.close();}
});
test('profile and personal counts use authenticated read-only token while agreement verification is offline',async()=>{
 const dom=new JSDOM('<div id="screen"></div>',{url:'https://nene.test',runScripts:'outside-only'}),w=dom.window;
 try{
  const paths=[];let gated=0;
  w.setNav=()=>{};w.toast=()=>{};w.neneAuthGetUserId=async()=>USER;w.NENE_PAID_WALLET=710;
  w.NENE_DIRECTOR_CONFIG={backendUrl:'https://api.test'};
  w.neneAuthGetAccountToken=async()=>token(USER);
  w.neneAuthGetAccessToken=async()=>{gated++;throw Error('Agreement temporarily unreachable');};
  w.fetch=async(url,options)=>{assert.equal(options.headers.Authorization,'Bearer '+token(USER));const path=new URL(url).pathname;paths.push(path);return {ok:true,json:async()=>path.endsWith('/profile')?{profile:{display_name:'Confirmed Name'}}:{videos:[],items:[]}};};
  w.eval(source('profile.js'));await w.renderProfile();await tick();
  assert.equal(w.document.querySelector('#profileDisplayName').textContent,'Confirmed Name');
  assert.ok(paths.includes('/api/account/profile'));assert.ok(paths.includes('/api/generations'));assert.equal(gated,0);
 }finally{dom.window.close();}
});
