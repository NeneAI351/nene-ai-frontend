const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),{JSDOM}=require('jsdom');
const source=file=>fs.readFileSync(__dirname+'/../'+file,'utf8');
const PRIMARY='https://api.neneai.app',BACKUP='https://nene-ai.onrender.com';
const ok={ok:true,status:200,json:async()=>({accepted:true})};
function setup(fetch, backend=BACKUP){
 const w=new JSDOM('<div></div>',{url:'https://neneai.app',runScripts:'outside-only'}).window;
 w.eval(source('auth-config.js'));
 if(backend!==BACKUP)w.NENE_DIRECTOR_CONFIG={backendUrl:backend};
 w.fetch=fetch;w.localStorage.setItem('sb-session-test','existing-session');w.localStorage.setItem('nene_ai_projects_v2:owner','existing-projects');
 const auth=w.NENE_AUTH_CONFIG;w.eval(source('app-api-route.js'));
 assert.equal(w.NENE_AUTH_CONFIG,auth);
 assert.equal(w.localStorage.getItem('sb-session-test'),'existing-session');
 assert.equal(w.localStorage.getItem('nene_ai_projects_v2:owner'),'existing-projects');
 return w;
}
test('new production address connects without changing existing login or repeating successful reads',async()=>{
 const calls=[],w=setup(async(...args)=>{calls.push(args);return ok;});
 try {
 assert.equal(w.NENE_DIRECTOR_CONFIG.backendUrl,PRIMARY);
 w.eval(source('account-setup.js'));
 assert.equal(await w.neneAccountSetup.sync({user:{id:'existing-owner'},access_token:'existing-token'}),true);
 assert.equal(calls.length,1);assert.equal(calls[0][0],PRIMARY+'/api/account/agreement');assert.equal(calls[0][1].headers.Authorization,'Bearer existing-token');
 assert.equal(await w.neneAccountSetup.sync({user:{id:'existing-owner'},access_token:'existing-token'}),true);assert.equal(calls.length,1);
 }finally{w.close();}
});
test('failed account-service connection falls back to the old address with identical auth, and future jobs use the working route once',async()=>{
 const calls=[],w=setup(async(url,init)=>{calls.push({url,init});if(url.startsWith(PRIMARY))throw new TypeError('network');return ok;});
 try{
 w.eval(source('account-setup.js'));assert.equal(await w.neneAccountSetup.sync({user:{id:'existing-owner'},access_token:'existing-token'}),true);
 assert.deepEqual(calls.map(c=>c.url),[PRIMARY+'/api/account/agreement',BACKUP+'/api/account/agreement']);
 assert.equal(calls[0].init.headers.Authorization,calls[1].init.headers.Authorization);
 assert.equal(w.NENE_DIRECTOR_CONFIG.backendUrl,BACKUP);
 const options={method:'POST',headers:{'Idempotency-Key':'once'},body:'{"prompt":"test"}'};
 await w.fetch(w.NENE_DIRECTOR_CONFIG.backendUrl+'/api/generate',options);
 assert.equal(calls.length,3);assert.equal(calls[2].url,BACKUP+'/api/generate');assert.equal(calls[2].init,options);
 }finally{w.close();}
});
test('gateway failure switches read route; a failed backup can recover to the branded route',async()=>{
 let calls=[],bad=PRIMARY,w=setup(async(url)=>{calls.push(url);return url.startsWith(bad)?{ok:false,status:503}:ok;});
 try{
 assert.equal(await w.fetch(PRIMARY+'/api/wallet/paid'),ok);assert.equal(w.NENE_DIRECTOR_CONFIG.backendUrl,BACKUP);
 bad=BACKUP;assert.equal(await w.fetch(BACKUP+'/api/wallet/paid'),ok);assert.equal(w.NENE_DIRECTOR_CONFIG.backendUrl,PRIMARY);
 assert.deepEqual(calls,[PRIMARY+'/api/wallet/paid',BACKUP+'/api/wallet/paid',BACKUP+'/api/wallet/paid',PRIMARY+'/api/wallet/paid']);
 }finally{w.close();}
});
test('401, 403 and rate limits never fail over or bypass authorization',async()=>{
 for(const status of [401,403,429]){
  let calls=0,w=setup(async()=>{calls++;return {ok:false,status};});
  try{assert.equal((await w.fetch(PRIMARY+'/api/account/agreement')).status,status);assert.equal(calls,1);}finally{w.close();}
 }
});
test('writes, unknown URLs and non-startup reads keep the original fetch semantics and are never replayed',async()=>{
 const calls=[],w=setup(async(...args)=>{calls.push(args);throw new TypeError('network');});
 try{
 const cases=[[PRIMARY+'/api/account/agreement',{method:'POST',body:'x'}],[PRIMARY+'/api/payments/checkout',{method:'POST',body:'x'}],[PRIMARY+'/api/generate',{method:'POST',body:'x'}],[PRIMARY+'/api/jobs/123',{}],['https://ofsfhxtpaudxhrgceoiz.supabase.co/auth/v1/token',{method:'POST'}],['https://other.test/api/account/agreement',{}],['./index.html',{}]];
 for(const [u,i] of cases)await assert.rejects(w.fetch(u,i),TypeError);
 assert.deepEqual(calls,cases);assert.equal(w.NENE_DIRECTOR_CONFIG.backendUrl,PRIMARY);
 }finally{w.close();}
});
test('cancelled requests are never retried',async()=>{
 const calls=[],w=setup(async(url,init)=>{calls.push(url);return new Promise((_,reject)=>init.signal.addEventListener('abort',()=>reject(new DOMException('cancelled','AbortError')),{once:true}));});
 try {
 const controller=new w.AbortController(),promise=w.fetch(PRIMARY+'/api/wallet/paid',{signal:controller.signal});controller.abort();
 await assert.rejects(promise,{name:'AbortError'});assert.equal(calls.length,1);
 }finally{w.close();}
});
test('slow first read is bounded and backup still receives the same headers',async()=>{
 const calls=[],w=setup(async(url,init)=>{calls.push({url,init});if(url.startsWith(PRIMARY))return new Promise((_,reject)=>init.signal.addEventListener('abort',()=>reject(new DOMException('timeout','AbortError')),{once:true}));return ok;});
 try {
 const timer=w.setTimeout.bind(w);w.setTimeout=(fn,ms)=>timer(fn,ms===5000?0:ms);
 const headers={Authorization:'Bearer mock'};
 assert.equal(await w.fetch(PRIMARY+'/api/wallet/paid',{headers}),ok);
 assert.equal(calls.length,2);assert.equal(calls[1].init.headers,headers);
 assert.equal(w.NENE_DIRECTOR_CONFIG.backendUrl,BACKUP);
 }finally{w.close();}
});
test('staging is untouched',async()=>{
 const fetch=()=>Promise.resolve(ok),w=setup(fetch,'https://nene-ai-staging.onrender.com');
 try{assert.equal(w.fetch,fetch);assert.equal(w.NENE_DIRECTOR_CONFIG.backendUrl,'https://nene-ai-staging.onrender.com');}finally{w.close();}
});
