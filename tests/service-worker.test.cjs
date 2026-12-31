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
 const urls=['https://app.test/auth.js?v=67','https://app.test/account-setup.js?v=52','https://app.test/normal-download.js?v=2','https://app.test/storage-api.js?v=1','https://app.test/feedback.js?v=3','https://app.test/vendor/supabase-js-2.117.3.js?v=1','https://app.test/lagos.webp'];
 let networkCalls=0;const call=worker(Object.fromEntries(urls.map(u=>[u,new Response('cached '+u)])),async()=>{networkCalls++;throw Error('network');});
 for(const url of urls)assert.equal(await (await call({method:'GET',url,mode:'cors'})).text(),'cached '+url);
 assert.equal(networkCalls,0);
});
test('a slow shell returns the complete cached app within the short deadline without blocking on network',async()=>{
 let finished;
 const network=()=>new Promise(resolve=>finished=resolve);
 const call=worker({'./index.html':new Response('<html>installed</html>')},network,{
  setTimeout:(fn,ms)=>{assert.notEqual(ms,2500);assert.notEqual(ms,650);return setTimeout(fn,ms);},clearTimeout
 });
 const response=await call({method:'GET',url:'https://app.test/',mode:'navigate'});
 assert.match(await response.text(),/installed/);
 finished(new Response('<html>sw.js?v=92 updated</html>'));
 await new Promise(r=>setTimeout(r,10));
 assert.ok(call.written.some(w=>w.body.includes('updated')));
});
test('explicit refresh discovers newer online HTML without mixing incomplete versions',async()=>{
 const call=worker({'./index.html':new Response('<html>old</html>')},async()=>new Response('<html>sw.js?v=93 newer</html>'));
 const response=await call({method:'GET',url:'https://app.test/',mode:'navigate',cache:'reload'});
 assert.match(await response.text(),/newer/);assert.equal(call.written.length,0);
});

test('cached launch returns immediately even when network never responds, and keeps new versions coherent',async()=>{
 let release;
 const call=worker({'./index.html':new Response('<html>installed</html>')},()=>new Promise(r=>release=r));
 const start=Date.now(),res=await call({method:'GET',url:'https://app.test/',mode:'navigate',cache:'default'});
 assert.equal(await res.text(),'<html>installed</html>');
 assert.ok(Date.now()-start<500,'warm launch should not wait for HTTP');
 release(new Response('<html>sw.js?v=93 future</html>'));await new Promise(r=>setTimeout(r,15));assert.equal(call.written.length,0);
});
test('manual refresh falls back to saved shell by a subsecond deadline',async()=>{
 let release,requested;
 const call=worker({'./index.html':new Response('<html>installed</html>')},()=>new Promise(r=>release=r),{
 setTimeout:(fn,ms)=>{if(ms===650){requested=ms;return setTimeout(fn,0);}return setTimeout(fn,ms);},clearTimeout});
 const res=await call({method:'GET',url:'https://app.test/',mode:'navigate',cache:'reload'});
 assert.equal(requested,650);assert.match(await res.text(),/installed/);
 release(new Response('<html>sw.js?v=92 refreshed</html>'));await new Promise(r=>setTimeout(r,15));
});

test('recovery or callback query keeps navigation on the network-first path',async()=>{
 const call=worker({'./index.html':new Response('<html>installed</html>')},async()=>new Response('<html>sw.js?v=93 recovery</html>'));
 const res=await call({method:'GET',url:'https://app.test/index.html?code=test-only',mode:'navigate',cache:'default'});
 assert.match(await res.text(),/recovery/);assert.equal(call.written.length,0);
});

test('explicit recovery index requests current online auth shell before cached shell',async()=>{
 const call=worker({'./index.html':new Response('<html>old cached app</html>')},async()=>new Response('<html>sw.js?v=92 current reset UI</html>'));
 const res=await call({method:'GET',url:'https://app.test/index.html',mode:'navigate',cache:'default'});
 assert.match(await res.text(),/current reset UI/);
});


test('preinstalled AI editor wrapper and worker keep loading without an extra network request',async()=>{
 const urls=['https://app.test/vendor/ffmpeg/ffmpeg.js?v=0.12.15','https://app.test/vendor/ffmpeg/814.ffmpeg.js'];
 let networkCalls=0;const call=worker(Object.fromEntries(urls.map(u=>[u,new Response('cached '+u)])),async()=>{networkCalls++;throw Error('network');});
 for(const url of urls)assert.equal(await (await call({method:'GET',url,mode:'cors'})).text(),'cached '+url);
 assert.equal(networkCalls,0);
});
