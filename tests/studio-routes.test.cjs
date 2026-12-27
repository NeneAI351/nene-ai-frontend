const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),{JSDOM}=require('jsdom');
function setup(){const w=new JSDOM('<div id="screen"></div>',{runScripts:'outside-only',url:'https://app.test'}).window,calls=[];w.setNav=()=>{};w.toast=message=>{throw Error(message)};w.renderCreateHub=()=>calls.push('back');w.neneOpenVideoEditor=options=>calls.push(options);w.neneOpenVideoStudio=type=>calls.push(type);const source=fs.readFileSync('index.html','utf8');w.eval('const screen=document.getElementById("screen");'+source.slice(source.indexOf('function openFeature(type){'),source.indexOf('function chips(arr)')));return {w,calls};}
test('Music, Captions and Formats shortcuts open actual editor tools',async()=>{const t=setup();for(const [key,tool] of [['audio','Audio'],['captions','Captions'],['formats','Format']]){await t.w.openFeature(key);assert.equal(t.calls.at(-1).tool,tool);}t.w.close();});
test('unconnected Studio capabilities provide truthful status and working alternatives, with no fake save or queued actions',async()=>{const t=setup();for(const key of ['models','images','enhance','translate']){await t.w.openFeature(key);const d=t.w.document;assert.match(d.body.textContent,/not (available|connected)/);assert.doesNotMatch(d.body.textContent,/Build in prototype|queued|workflow saved/);const button=d.querySelector('.gold');await button.onclick();assert.ok(t.calls.length);await t.w.openFeature(key);await d.querySelector('.back').onclick();assert.equal(t.calls.at(-1),'back');}t.w.close();});

test('My Creations AI Voice opens a library, not the generation form',()=>{
 const {w}=setup(),d=w.document;
 let nav,library,creator=false;w.setNav=key=>{nav=key;};w.openFeature=()=>{creator=true;};
 w.neneLoadSavedVoiceTracks=root=>{library=root;};
 const source=fs.readFileSync('index.html','utf8');
 w.eval('const screen=document.getElementById("screen");'+source.slice(source.indexOf('function renderCreations(category){'),source.indexOf('// The dedicated Profile module')));
 w.renderCreations('voice');
 assert.equal(nav,'creations');assert.equal(d.querySelector('h1').textContent,'AI Voice');
 assert.equal(library,d.getElementById('neneCreationCategory'));assert.equal(creator,false);
 w.renderCreations();assert.ok([...d.querySelectorAll('button.card b')].some(b=>b.textContent==='AI Voice'));w.close();
});

test('Story creator’s on-screen arrow points to Create, not Home',()=>{
 const html=fs.readFileSync('index.html','utf8');
 const storyTool=html.slice(html.indexOf('function openTool(type){'),html.indexOf('const genBtn=document.getElementById(\'neneGenerateBtn\');'));
 assert.match(storyTool,/aria-label="Back to Create" onclick="renderCreateHub\(\)"/);
 assert.doesNotMatch(storyTool,/Back to Home/);
});

test('Studio Edit and Picture Editor arrows return directly to Create',async()=>{
 const {w}=setup();let destination;
 w.renderCreateHub=()=>{destination='create';};w.neneOpenStudio=()=>{destination='other studio';};
 w.neneAuthGetUserId=async()=>null;
 w.eval(fs.readFileSync('photo-design.js','utf8'));
 w.neneOpenMediaEditing();
 w.document.querySelector('.toolhead .back').click();assert.equal(destination,'create');
 destination=null;await w.neneOpenPhotoDesign();w.document.querySelector('.toolhead .back').click();
 assert.equal(destination,'create');w.close();
});

async function setupPhotoUpload(fetcher) {
 const w=new JSDOM('<div id="screen"></div>',{runScripts:'outside-only',url:'https://app.test'}).window;
 const calls=[], canvases=[], urls=[], revoked=[];
 w.setNav=()=>{};
 w.neneAuthGetAccessToken=async()=> 'token';
 w.neneAuthGetUserId=async()=> 'owner';
 w.NENE_DIRECTOR_CONFIG={backendUrl:'https://api.app.test'};
 w.URL.createObjectURL=file=>{urls.push(file);return 'blob:https://app.test/'+urls.length;};
 w.URL.revokeObjectURL=url=>revoked.push(url);
 w.Image=class {naturalWidth=4000;naturalHeight=3000;async decode(){}};
 w.HTMLCanvasElement.prototype.getContext=function(){return {drawImage:(_image,x,y,width,height)=>canvases.push({width,height})};};
 w.HTMLCanvasElement.prototype.toBlob=function(callback,type){callback(new w.Blob([new Uint8Array(800*1024)],{type}));};
 w.fetch=async(url,opts)=>{
   const action=url.pathname.split('/').pop();
   calls.push({action,opts});
   if(action==='availability')return {ok:true,json:async()=>({available:true})};
   if(fetcher)return fetcher(action,opts,calls);
   if(action==='quote')return {ok:true,json:async()=>({quote_id:'reviewed',credit_cost:30})};
   return {ok:true,json:async()=>({id:'result',image_url:'https://app.test/result.webp'})};
 };
 w.eval(fs.readFileSync('photo-design.js','utf8'));
 await w.neneOpenPhotoDesign();
 const form=w.document.querySelector('form'),input=form.querySelector('input'),prompt=form.querySelector('textarea');
 const select=async(photo)=>{Object.defineProperty(input,'files',{value:[photo],configurable:true});await input.onchange();prompt.value='Change the background';};
 const submit=()=>form.onsubmit(new w.Event('submit'));
 return {w,form,input,prompt,calls,canvases,urls,revoked,select,submit};
}

test('large Picture Edit photo is optimized only for price review; original stays selected and generation still needs confirmation',async()=>{
 const t=await setupPhotoUpload();
 const original=new t.w.File([new Uint8Array(6500*1024)],'large.jpg',{type:'image/jpeg'});
 await t.select(original);const preview=t.form.parentElement.querySelector('img').src;
 await t.submit();
 assert.deepEqual(t.calls.map(x=>x.action),['availability','quote']);
 const uploaded=t.calls[1].opts.body.get('image');
 assert.equal(uploaded.type,'image/jpeg');assert.ok(uploaded.size<=1536*1024);assert.ok(uploaded.size<original.size);
 assert.deepEqual(t.canvases,[{width:2048,height:1536}]);
 assert.equal(t.input.files[0],original);assert.equal(t.form.parentElement.querySelector('img').src,preview);
 assert.equal(t.calls[1].opts.body.get('prompt'),'Change the background');
 assert.ok(t.calls[1].opts.signal);assert.match(t.form.textContent,/30 credits/);
 await t.submit();assert.deepEqual(t.calls.map(x=>x.action),['availability','quote','edits']);
 assert.equal(t.calls[2].opts.signal,undefined);assert.equal(JSON.parse(t.calls[2].opts.body).quote_id,'reviewed');t.w.close();
});

test('transparent large Picture Edit PNG is encoded as WebP and small photos remain unchanged',async()=>{
 const t=await setupPhotoUpload();
 const large=new t.w.File([new Uint8Array(3*1024*1024)],'large.png',{type:'image/png'});
 await t.select(large);await t.submit();assert.equal(t.calls[1].opts.body.get('image').type,'image/webp');
 const small=new t.w.File([new Uint8Array(200*1024)],'small.png',{type:'image/png'});
 await t.select(small);await t.submit();assert.equal(t.calls[2].opts.body.get('image'),small);
 t.w.close();
});

test('interrupted Picture Edit quote retains inputs and retries only on a user tap',async()=>{
 let attempts=0;
 const t=await setupPhotoUpload(async(action,opts)=>{
   assert.equal(action,'quote');
   if(++attempts===1)throw Object.assign(new Error('Failed to fetch'),{name:'TypeError'});
   return {ok:true,json:async()=>({quote_id:'reviewed',credit_cost:30})};
 });
 const original=new t.w.File([new Uint8Array(2*1024*1024)],'large.jpg',{type:'image/jpeg'});
 await t.select(original);await t.submit();
 assert.match(t.form.parentElement.textContent,/upload was interrupted.*No credits were charged/);
 assert.equal(t.input.files[0],original);assert.equal(t.prompt.value,'Change the background');
 assert.equal(t.form.querySelector('button').disabled,false);
 assert.deepEqual(t.calls.map(x=>x.action),['availability','quote']);
 await t.submit();assert.deepEqual(t.calls.map(x=>x.action),['availability','quote','quote']);assert.match(t.form.textContent,/30 credits/);
 t.w.close();
});

test('only Picture Edit quote has a two minute upload deadline; timeout allows safe manual retry',async()=>{
 const t=await setupPhotoUpload(async(action,opts)=>{
   assert.equal(action,'quote');
   return new Promise((_resolve,reject)=>opts.signal.addEventListener('abort',()=>reject(Object.assign(new Error('aborted'),{name:'AbortError'}))));
 });
 const original=new t.w.File(['tiny'],'small.png',{type:'image/png'});
 await t.select(original);
 const originalSetTimeout=t.w.setTimeout.bind(t.w);
 let timeout;
 t.w.setTimeout=(callback,ms)=>{if(ms===120000){timeout=ms;return originalSetTimeout(callback,0);}return originalSetTimeout(callback,ms);};
 await t.submit();assert.equal(timeout,120000);assert.match(t.form.parentElement.textContent,/upload took too long.*No credits were charged/);
 assert.equal(t.input.files[0],original);assert.equal(t.prompt.value,'Change the background');
 assert.deepEqual(t.calls.map(x=>x.action),['availability','quote']);t.w.close();
});
