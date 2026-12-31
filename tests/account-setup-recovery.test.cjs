const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {JSDOM}=require('jsdom');
const setup=fs.readFileSync('account-setup.js','utf8');
const auth=fs.readFileSync('auth.js','utf8');
const token=(access_token,id='owner')=>({access_token,user:{id,user_metadata:{}}});
const reply=(status,accepted=true)=>({ok:status===200,status,json:async()=>({accepted})});
async function fixture(t,handler,refresh) {
 const dom=new JSDOM('<div id="screen"></div>',{url:'https://test.example/',runScripts:'outside-only'});
 t.after(()=>dom.window.close());
 const w=dom.window;let session=null,callback,refreshes=0,signouts=0;
 const calls=[];
 const sdk={onAuthStateChange:fn=>{callback=fn;return {data:{subscription:{}}};},
 getSession:async()=>({data:{session},error:null}),
 refreshSession:async()=>{refreshes++;return refresh?refresh(api):api.set(token('fresh'));},
 signOut:async()=>{signouts++;session=null;}};
 const api={w,calls,counts:()=>({refreshes,signouts}),set(value){session=value;return {data:{session:value},error:null};},event(type,value){session=value;callback(type,value);}};
 w.NENE_AUTH_CONFIG={supabaseUrl:'https://auth.example',supabaseAnonKey:'public-test-configuration'};
 w.NENE_DIRECTOR_CONFIG={backendUrl:'https://api.example'};
 w.supabase={createClient:()=>({auth:sdk})};
 w.fetch=async(_,o)=>{calls.push([o.method,o.headers.Authorization]);return handler(o,calls.length);};
 w.eval(setup);w.eval(auth);await new Promise(r=>setTimeout(r,10));api.set(token('old'));return api;
}
test('rejected GET refreshes same owner once and returns current token',async t=>{
 const f=await fixture(t,o=>reply(o.headers.Authorization==='Bearer old'?401:200));
 const results=await Promise.all([f.w.neneAuthGetAccessToken(),f.w.neneAuthGetAccessToken()]);
 assert.deepEqual(results,['fresh','fresh']);assert.deepEqual(f.calls,[['GET','Bearer old'],['GET','Bearer fresh']]);assert.deepEqual(f.counts(),{refreshes:1,signouts:0});
 assert.equal(await f.w.neneAuthGetAccessToken(),'fresh');assert.equal(f.calls.length,2);
});
test('continued 401 fails closed, subsequent taps do not refresh again',async t=>{
 const f=await fixture(t,()=>reply(401));
 await assert.rejects(f.w.neneAuthGetAccessToken(),/could not be verified/);
 await assert.rejects(f.w.neneAuthGetAccessToken(),/fresh sign-in/);
 assert.deepEqual(f.counts(),{refreshes:1,signouts:0});
 assert.equal(f.calls.length,3);
});
test('403 never refreshes',async t=>{
 const f=await fixture(t,()=>reply(403));
 await assert.rejects(f.w.neneAuthGetAccessToken(),/could not be verified/);
 assert.deepEqual(f.counts(),{refreshes:0,signouts:0});
});
test('refresh failure leaves account unchanged and no retry',async t=>{
 const f=await fixture(t,()=>reply(401),()=>({data:{session:null},error:new Error('refused')}));
 await assert.rejects(f.w.neneAuthGetAccessToken(),/fresh sign-in/);
 assert.equal(f.calls.length,1);assert.deepEqual(f.counts(),{refreshes:1,signouts:0});
});
test('owner switch during refresh does not replay old request with other credentials',async t=>{
 const f=await fixture(t,()=>reply(401),api=>{api.event('TOKEN_REFRESHED',token('other','other-owner'));return {data:{session:token('other','other-owner')},error:null};});
 await assert.rejects(f.w.neneAuthGetAccessToken(),/fresh sign-in/);
 assert.equal(f.calls.length,1);assert.deepEqual(f.counts(),{refreshes:1,signouts:0});
});
test('temporary connection failure retains existing read retry without refresh',async t=>{
 const f=await fixture(t,(_,n)=>reply(n===1?503:200));
 assert.equal(await f.w.neneAuthGetAccessToken(),'old');
 assert.equal(f.calls.length,2);assert.deepEqual(f.counts(),{refreshes:0,signouts:0});
});
