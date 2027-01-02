const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {JSDOM}=require('jsdom');
const read=name=>fs.readFileSync(require('node:path').join(__dirname,'..',name),'utf8');
const tick=()=>new Promise(r=>setImmediate(r));
function setup(){
 const dom=new JSDOM('<div id="screen"></div>',{url:'https://nene.test',runScripts:'outside-only'});
 const w=dom.window,d=w.document; let owner='test-owner';const calls=[];
 w.neneAuthGetUserId=async()=>owner;
 w.renderCreations=category=>{calls.push(category);d.querySelector('#screen').replaceChildren(d.createElement('main'));};
 w.openFeature=category=>calls.push(category);
 w.eval(read('creation-assistant.js'));
 return {w,d,calls,owner:()=>owner,setOwner:x=>owner=x,close:()=>dom.window.close()};
}
for(const [category,label] of Object.entries({videos:'Videos',photos:'Photos',plans:'AI Director plans',stories:'Story films',ads:'Advertisements',social:'Social videos',voice:'AI Voice',edits:'Video edits',characters:'Characters'})){
 test('assistant opens correct saved category '+category,async()=>{
 const t=setup();try{
 const box=t.d.createElement('p');t.d.querySelector('#screen').append(box);
 t.w.neneCreationReady(box,'Confirmed saved work',category,t.owner());
 assert.match(box.textContent,/Your creation is ready/);assert.match(box.textContent,/Open in My Creations/);assert.equal(box.querySelector('button').dataset.creationDestination,category);
 t.w.neneCreationReady(box,'Confirmed saved work (updated)',category,t.owner());
 assert.equal(box.querySelectorAll('button').length,1);
 const button=box.querySelector('button');button.click();await tick();assert.deepEqual(t.calls,[category]);
 }finally{t.close();}
 });
}
test('no navigation for sign-out, switched account, or detached view',async()=>{
 const t=setup();try{
 const box=t.d.createElement('p');t.d.querySelector('#screen').append(box);
 t.w.neneCreationReady(box,'Saved','plans',t.owner());const button=box.querySelector('button');
 for(const owner of [null,'different-owner']){t.setOwner(owner);button.click();await tick();assert.equal(t.calls.length,0);}
 t.setOwner('test-owner');box.remove();button.click();await tick();assert.equal(t.calls.length,0);
 }finally{t.close();}
});
test('in progress, error, and detached views never get success links',()=>{
 const t=setup();try{
 const box=t.d.createElement('p');t.d.querySelector('#screen').append(box);
 t.w.neneCreationStatus(box,'Planning','plan');assert.equal(box.querySelector('button'),null);
 t.w.neneCreationReady(box,'Saved','plans',null);assert.equal(box.querySelector('button'),null);
 t.w.neneCreationReady(box,'Saved','invalid',t.owner());assert.equal(box.querySelector('button'),null);
 t.w.neneCreationReady(box,'Saved','plans',t.owner());assert.ok(box.querySelector('button'));
 t.w.neneCreationStatus(box,'Planning another','plan');assert.equal(box.querySelector('button'),null);
 }finally{t.close();}
});
test('Director submits once, keeps plan on screen when wallet refresh fails, and opens saved plan list without another charge',async()=>{
 const t=setup();try{
 const {w,d}=t;let posts=0,gets=0;
 w.NENE_DIRECTOR_CONFIG={backendUrl:'https://api.nene.test'};
 w.neneAuthGetAccessToken=async()=> 'x.'+Buffer.from(JSON.stringify({sub:t.owner()})).toString('base64url')+'.x';
 w.setNav=()=>{};w.neneRefreshPaidWallet=async()=>{throw Error('network');};
 w.NENEStudioUI={enhance:()=>{}};w.toast=()=>{};
 const plan={id:'plan-id',brief:{idea:'Create a short advertisement',scene_seconds:6,aspect_ratio:'16:9'},plan:{title:'Saved plan',summary:'A test plan',continuity_notes:'Match shots',scenes:[{title:'Scene one',visual_prompt:'Gold light',narration:'Hello'}]}};
 w.fetch=async(url,options)=>{
  if(url.endsWith('/status'))return {ok:true,json:async()=>({available:true,credit_cost:20,scene_durations:[6,8,10],message:'Available'})};
  if(options.method==='POST'){posts++;return {ok:true,json:async()=>plan};}
  gets++;return {ok:true,json:async()=>({items:[plan]})};
 };
 w.eval(read('director.js'));
 w.renderCreations=async category=>{assert.equal(category,'plans');await w.neneOpenDirectorPlans(true);};
 await w.neneOpenDirector();
 d.querySelector('#directorIdea').value='Create a short advertisement';
 // Replay a delayed auth notification from the already authenticated account.
 w.dispatchEvent(new w.CustomEvent('nene-auth-changed',{detail:{owner:t.owner()}}));
 assert.equal(d.querySelector('#directorIdea').value,'Create a short advertisement');
 await w.neneBuildDirectorPlan();
 assert.equal(posts,1);
 assert.match(d.querySelector('#directorResult').textContent,/Saved plan/);
 assert.match(d.querySelector('#directorMessage').textContent,/production plan is saved/);
 assert.doesNotMatch(d.querySelector('#directorMessage').textContent,/network/);
 d.querySelector('#directorMessage button').click();await tick();await tick();
 assert.match(d.querySelector('#directorSaved').textContent,/Saved plan/);assert.equal(gets,1);assert.equal(posts,1);
 }finally{t.close();}
});
test('auth still clears on actual account change and sign out; only known initial restoration is ignored',()=>{
 const auth=read('auth.js');
 const snippet=auth.slice(auth.indexOf('  function updateAuthUi(user)'),auth.indexOf('    const button = document.getElementById("neneAuthHeaderButton")',auth.indexOf('  function updateAuthUi(user)')));
 const emitted=[];const window={neneWorkspaceOwnerMatches:o=>o==='same',dispatchEvent:e=>emitted.push(e.detail.owner)};
 class CustomEvent{constructor(name,options){this.detail=options.detail;}}
 const update=new Function('window','CustomEvent','let currentAuthUser=null,accountOwnerEpoch=0;'+snippet+'\n}\nreturn updateAuthUi;')(window,CustomEvent);
 update({id:'same'});assert.deepEqual(emitted,[]);
 update({id:'different'});update({id:'same'});update(null);assert.deepEqual(emitted,['different','same',null]);
});
test('new cached shell references identical versions for every changed asset',()=>{
 const html=read('index.html'),sw=read('sw.js');assert.match(sw,/nene-ai-shell-v165/);assert.match(html,/sw\.js\?v=95/);
 for(const file of ['movie-studio','movie-download','auth','creation-assistant','director','video-studio','story-studio','photo-design','ai-video-section','ai-video-edit','ad-studio','social-content','script-writer','video-editor','characters','lip-sync','translate-subtitles']){
  const match=html.match(new RegExp(file+'\\.js\\?v=\\d+'));assert.ok(match,file);assert.ok(sw.includes(match[0]),file);
 }
 const crypto=require('node:crypto');for(const m of html.matchAll(/<script(?: [^>]*)?>([\s\S]*?)<\/script>/g)){if(!m[1].trim())continue;const hash=crypto.createHash('sha256').update(m[1]).digest('base64');assert.ok(html.includes(hash),'CSP hash missing');}
});


test('saved-result recovery is not a full-film success and links only the correct account and category',async()=>{
 const t=setup();try{const box=t.d.createElement('div');t.d.querySelector('#screen').append(box);
 t.w.neneCreationRecovery(box,'The edited section is saved; full rebuild can be retried.','videos',t.owner());
 assert.equal(box.querySelector('.creation-guide').dataset.phase,'recovery');assert.doesNotMatch(box.textContent,/Your creation is ready!/);
 const button=box.querySelector('button');t.setOwner('different');button.click();await tick();assert.deepEqual(t.calls,[]);
 t.setOwner('test-owner');button.click();await tick();assert.deepEqual(t.calls,['videos']);
 }finally{t.close();}
});
test('a second confirmed destination updates both visible text and destination data',async()=>{
 const t=setup();try{const box=t.d.createElement('div');t.d.querySelector('#screen').append(box);
 t.w.neneCreationReady(box,'Section saved','videos',t.owner());t.w.neneCreationReady(box,'Full film saved','edits',t.owner());
 assert.equal(box.querySelectorAll('button').length,1);assert.equal(box.querySelector('button').dataset.creationDestination,'edits');
 box.querySelector('button').click();await tick();assert.deepEqual(t.calls,['edits']);
 }finally{t.close();}
});
test('lip-sync saved result keeps its assistant link even when the preview URL fails',async()=>{
 const t=setup();try{
  const job='11111111-1111-4111-8111-111111111111';
  t.w.setNav=()=>{};t.w.NENE_DIRECTOR_CONFIG={backendUrl:'https://api.nene.test'};t.w.neneAuthGetAccessToken=async()=>'test-only';
  t.w.localStorage.setItem('nene-lip-sync:'+t.owner(),JSON.stringify({job}));
  let posts=0;
  t.w.fetch=async(url,opts)=>{if(opts.method==='POST')posts++;
   if(url.pathname.endsWith('/options'))return {ok:true,json:async()=>({available:true,videos:[{id:'video',duration:10}],voices:[{id:'voice',duration:10}],credits_per_second:10})};
   if(url.pathname.endsWith('/media-url'))return {ok:false,status:503,json:async()=>({detail:'Preview unavailable'})};
   return {ok:true,json:async()=>({generation:{status:'succeeded'}})};
  };
  t.w.eval(read('lip-sync.js'));await t.w.neneOpenLipSync();await tick();await tick();
  const b=t.d.querySelector('[data-creation-destination=videos]');assert.ok(b);
  assert.match(t.d.querySelector('[role=status]').textContent,/saved/);b.click();await tick();assert.deepEqual(t.calls,['videos']);assert.equal(posts,0);
 }finally{t.close();}
});
test('guide uses the repeated original Nene wink and respects reduced-motion and data-saving settings',()=>{
 const t=setup();try{
  const box=t.d.createElement('div');t.d.querySelector('#screen').append(box);
  t.w.neneCreationStatus(box,'Working','editing');
  const source=box.querySelector('source');assert.equal(source.getAttribute('media'),'(prefers-reduced-motion: no-preference)');
  assert.match(source.getAttribute('srcset'),/nene-guide-wink\.webp\?v=1/);
  assert.match(box.querySelector('img').getAttribute('src'),/nene-still\.webp/);
  Object.defineProperty(t.w.navigator,'connection',{value:{saveData:true},configurable:true});
  t.w.neneCreationStatus(box,'Saved','done');assert.equal(box.querySelector('source'),null);
  assert.match(read('sw.js'),/nene-guide-wink\.webp\?v=1/);
  const original=fs.readFileSync('nene-wink.webp'),looped=fs.readFileSync('nene-guide-wink.webp');
  assert.equal(original.length,looped.length);
  function chunks(buf){const result=[];for(let pos=12;pos+8<=buf.length;){let size=buf.readUInt32LE(pos+4);result.push({tag:buf.toString('ascii',pos,pos+4),data:buf.subarray(pos+8,pos+8+size)});pos+=8+size+(size%2);}return result;}
  const a=chunks(original),b=chunks(looped);assert.equal(b.find(x=>x.tag==='ANIM').data.readUInt16LE(4),0);
  assert.equal(a.length,b.length);
  for(let i=0;i<a.length;i++){assert.equal(a[i].tag,b[i].tag);const x=Buffer.from(a[i].data),y=Buffer.from(b[i].data);
   if(a[i].tag==='ANIM'){x.fill(0,4,6);y.fill(0,4,6);}
   if(a[i].tag==='ANMF'){x.fill(0,12,15);y.fill(0,12,15);}
   assert.deepEqual(x,y,'original compressed portrait frames unchanged');
  }
 }finally{t.close();}
});
