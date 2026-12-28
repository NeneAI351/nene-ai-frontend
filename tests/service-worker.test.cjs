const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
function worker(cached={},network=async()=>{throw Error('offline');},customTimers={}){
 const handlers={},written=[];
 const self={location:{origin:'https://app.test'},registration:{scope:'https://app.test/'},addEventListener:(name,fn)=>handlers[name]=fn};
 const cache={put:async(req,response)=>{written.push({url:req.url,body:await response.text()});}};
 vm.runInNewContext(fs.readFileSync('sw.js','utf8'),{self,URL,Response,AbortController,setTimeout:customTimers.setTimeout||setTimeout,clearTimeout:customTimers.clearTimeout||clearTimeout,caches:{match:async req=>cached[typeof req==='string'?req:req.url],open:async()=>cache},fetch:network});
 const call=request=>{let response;handlers.fetch({request,respondWith:p=>response=p,waitUntil:()=>{}});return response;};
 call.written=written;return call;
}
test('offline document navigation uses the shell, but missing scripts never receive HTML',async()=>{
 const call=worker({'./index.html':new Response('<html>shell</html>')});
 const shell=await call({method:'GET',url:'https://app.test/',mode:'navigate'});assert.match(await shell.text(),/shell/);
 const script=await call({method:'GET',url:'https://app.test/missing.js',mode:'cors'});assert.equal(script.status,503);assert.doesNotMatch(await script.text(),/<html>/);
});
test('service worker ignores API, cross-origin and non-GET requests',()=>{
 const call=worker();for(const req of [{method:'POST',url:'https://app.test/'},{method:'GET',url:'https://backend.test/api/wallet'},{method:'GET',url:'https://app.test/api/wallet'}])assert.equal(call(req),undefined);
});
test('installed versioned scripts and local authentication SDK load without network round trips',async()=>{
 const urls=['https://app.test/auth.js?v=61','https://app.test/feedback.js?v=2','https://app.test/vendor/supabase-js-2.117.3.js?v=1','https://app.test/lagos.webp'];
 let networkCalls=0;const call=worker(Object.fromEntries(urls.map(u=>[u,new Response('cached '+u)])),async()=>{networkCalls++;throw Error('network');});
 for(const url of urls)assert.equal(await (await call({method:'GET',url,mode:'cors'})).text(),'cached '+url);
 assert.equal(networkCalls,0);
});
test('a slow shell returns the complete cached app within the short deadline without blocking on network',async()=>{
 let finished;
 const network=()=>new Promise(resolve=>finished=resolve);
 const call=worker({'./index.html':new Response('<html>installed</html>')},network,{
  setTimeout:(fn,ms)=>ms===2500?setTimeout(fn,0):setTimeout(fn,ms),clearTimeout
 });
 const response=await call({method:'GET',url:'https://app.test/',mode:'navigate'});
 assert.match(await response.text(),/installed/);
 finished(new Response('<html>sw.js?v=76 updated</html>'));
 await new Promise(r=>setTimeout(r,10));
 assert.ok(call.written.some(w=>w.body.includes('updated')));
});
test('fresh HTML remains network-first and newer incomplete shell is not written into the old cache',async()=>{
 const call=worker({'./index.html':new Response('<html>old</html>')},async()=>new Response('<html>sw.js?v=77 newer</html>'));
 const response=await call({method:'GET',url:'https://app.test/',mode:'navigate'});
 assert.match(await response.text(),/newer/);assert.equal(call.written.length,0);
});
