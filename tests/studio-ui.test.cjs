const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),{JSDOM}=require('jsdom');
const OWNER='11111111-1111-4111-8111-111111111111',OTHER='22222222-2222-4222-8222-222222222222';
const read=name=>fs.readFileSync(__dirname+'/../'+name,'utf8');
async function settle(){for(let i=0;i<30;i++)await new Promise(r=>setImmediate(r));}
async function setup(tool,{signed=true,available=false,mode='text',voiceOnly=false,standardOnly=false,long=false}={}){
 const dom=new JSDOM('<div id="screen"></div>',{url:'https://nene.test',runScripts:'outside-only'}),w=dom.window;let owner=signed?OWNER:null;const calls=[];
 w.setNav=()=>{};w.renderHome=()=>{};w.renderCreateHub=()=>{};w.toast=()=>{};w.openFeature=()=>{};w.neneOpenAuth=()=>{};w.neneRequireAccount=async()=>true;
 w.neneAuthGetUserId=async()=>owner;w.neneAuthGetAccessToken=async()=>owner?'x.'+Buffer.from(JSON.stringify({sub:owner})).toString('base64url')+'.x':null;w.NENE_DIRECTOR_CONFIG={backendUrl:'https://api.test'};
 w.fetch=async(url,options={})=>{calls.push({url,options});let data=url.includes('/pricing/quote')?{recommended_credits:120}:url.endsWith('/api/providers')?{providers:long?[{id:'magic-hour',available:true,generation_types:['text-to-video']}]:[{id:'ltx',available:true,generation_types:['text-to-video']}]}:url.endsWith('/plans')?{items:[]}:url.endsWith('/status')?{available,credit_cost:'10',message:available?'10 paid credits':'Planning is not enabled yet.',...(long?{scene_durations:[6,8,10,20,30]}:{})}:{accepting_requests:available,message:'Paid generation is not enabled yet.',generate_audio_supported:true,...(long?{video_durations:{'magic-hour':[6,8,10,20,30]}}:{})};return {ok:true,json:async()=>data};};
 w.NENE_STANDARD_VIDEO_ONLY=standardOnly;
 w.eval(read('index.html').match(/function neneAddCreationHelp\(root,tool\)\{[\s\S]*?\n\}/)[0]);
 w.eval(read('studio-ui.js'));w.eval(read(tool+'.js'));
 const open=()=>tool==='ad-studio'?w.neneOpenAdvertisement():tool==='social-content'?w.neneOpenSocialContent():tool==='director'?w.neneOpenDirector():w.neneOpenVideoStudio(mode,{voiceOnly});
 await open();await settle();return {w,dom,calls,open,setOwner:id=>owner=id};
}
for(const tool of ['ad-studio','social-content','video-studio','director'])test(tool+': sign-in action follows actual session and private work clears on account change',async()=>{
 const s=await setup(tool),d=s.w.document,signin=d.querySelector('.studio-account button');assert.equal(signin.hidden,true);assert.match(d.querySelector('.studio-account-status').textContent,/Signed in/);
 s.setOwner(null);s.w.dispatchEvent(new s.w.Event('nene-auth-changed'));await settle();assert.equal(signin.hidden,false);assert.match(d.querySelector('.studio-account-status').textContent,/Sign in/);assert.equal(d.querySelector('[id$="-generate"],#directorGenerate').disabled,true);
 assert.equal(s.calls.filter(c=>c.options.method==='POST').length,0);s.dom.window.close();
});
for(const [tool,prefix] of [['ad-studio','ad'],['social-content','social'],['video-studio','video']])test(tool+': review precedes generate, disabled generation stays blocked and editing invalidates price',async()=>{
 const s=await setup(tool),d=s.w.document;
 for(const [name,value] of Object.entries({product:'Bread shop',audience:'Families',benefit:'Freshly baked bread',cta:'Visit today',idea:'A baker opens the oven to show fresh bread'})){const field=d.querySelector(`[name="${name}"]`);if(field)field.value=value;}
 const review=d.getElementById(prefix+'-review'),generate=d.getElementById(prefix+'-generate');assert.equal(review.hidden,false);assert.equal(generate.hidden,true);
 review.click();await settle();assert.equal(review.hidden,true);assert.equal(generate.hidden,false);assert.equal(generate.disabled,true);generate.click();await settle();assert.equal(s.calls.filter(c=>c.url.endsWith('/api/generations')).length,0);
 const field=d.querySelector('textarea');field.value+=' edited';field.dispatchEvent(new s.w.Event('input',{bubbles:true}));await settle();assert.equal(review.hidden,false);assert.equal(generate.hidden,true);s.dom.window.close();
});
test('AI Director rejects a previous account’s delayed plan response after switching accounts',async()=>{
 const s=await setup('director',{available:true});let release;let first=true;
 s.w.fetch=async(url)=>{if(url.endsWith('/status'))return {ok:true,json:async()=>({available:true,credit_cost:'10',message:'10 paid credits'})};if(first){first=false;await new Promise(r=>release=r);return {ok:true,json:async()=>({items:[{plan:{title:'PRIVATE OLD ACCOUNT PLAN',scenes:[]}}]})};}return {ok:true,json:async()=>({items:[{plan:{title:'New account plan',scenes:[]}}]})};};
 assert.equal(s.calls.some(call=>call.url.endsWith('/plans')),false);
 const opening=s.w.neneOpenDirectorPlans(true);await settle();assert.ok(release);s.setOwner(OTHER);s.w.dispatchEvent(new s.w.Event('nene-auth-changed'));await settle();release();await opening;await settle();assert.doesNotMatch(s.w.document.body.textContent,/PRIVATE OLD ACCOUNT PLAN/);assert.match(s.w.document.body.textContent,/New account plan/);s.dom.window.close();
});

test('standard-only advertisement quotes and sends the same 480p request', async () => {
 const s=await setup('ad-studio',{available:true});
 const {w}=s;
 w.NENE_STANDARD_VIDEO_ONLY=true;
 await s.open();
 const d=w.document;
 assert.deepEqual([...d.querySelector('#ad-resolution').options].map(o=>o.value),['480p']);
 for(const [name,value] of Object.entries({product:'Cake',audience:'Families',benefit:'Fresh cake',cta:'Order today'})){
  d.querySelector('#ad-'+name).value=value;
 }
 d.querySelector('#ad-review').click();
 await settle();
 assert.equal(s.calls.some(c=>c.url.endsWith('/pricing/quote')),false);
 assert.equal(d.querySelector('#ad-generate').disabled,true);
 const requests=[];
 w.fetch=async(url,options={})=>{
  requests.push({url,body:options.body && JSON.parse(options.body)});
  const data=url.endsWith('/providers')?{providers:['ltx','magic-hour'].map(id=>({id,available:true,generation_types:['text-to-video']}))}:
   url.endsWith('/quote')?{recommended_credits:142}:url.endsWith('/generations')?{generation_id:OWNER}:{generation:{status:'cancelled'}};
  return {ok:true,json:async()=>data};
 };
 d.querySelector('#ad-review').click();await settle();
 assert.deepEqual(requests.find(r=>r.url.endsWith('/quote')).body,{provider:'magic-hour',model:'minimax-h3',resolution:'480p',duration:6});
 d.querySelector('#ad-generate').click();await settle();
 const submitted=requests.find(r=>r.url.endsWith('/generations')).body;
 assert.equal(submitted.provider,'magic-hour');assert.equal(submitted.resolution,'480p');assert.equal(submitted.credit_limit,'142');
 s.dom.window.close();
});

test('standard-only social content quotes and sends the same 480p request', async () => {
 const s=await setup('social-content',{available:true});
 const {w}=s;
 w.NENE_STANDARD_VIDEO_ONLY=true;
 await s.open();
 const d=w.document;
 assert.deepEqual([...d.querySelector('#social-resolution').options].map(o=>o.value),['480p']);
 for(const [name,value] of Object.entries({idea:'Decorating a birthday cake',audience:'Families'})){
  d.querySelector('#social-'+name).value=value;
 }
 d.querySelector('#social-review').click();
 await settle();
 assert.equal(s.calls.some(c=>c.url.endsWith('/pricing/quote')),false);
 assert.equal(d.querySelector('#social-generate').disabled,true);
 const requests=[];
 w.fetch=async(url,options={})=>{
  requests.push({url,body:options.body && JSON.parse(options.body)});
  const data=url.endsWith('/providers')?{providers:['ltx','magic-hour'].map(id=>({id,available:true,generation_types:['text-to-video']}))}:
   url.endsWith('/quote')?{recommended_credits:142}:url.endsWith('/generations')?{generation_id:OWNER}:{generation:{status:'cancelled'}};
  return {ok:true,json:async()=>data};
 };
 d.querySelector('#social-review').click();await settle();
 assert.deepEqual(requests.find(r=>r.url.endsWith('/quote')).body,{provider:'magic-hour',model:'minimax-h3',resolution:'480p',duration:6});
 d.querySelector('#social-generate').click();await settle();
 const submitted=requests.find(r=>r.url.endsWith('/generations')).body;
 assert.equal(submitted.provider,'magic-hour');assert.equal(submitted.resolution,'480p');assert.equal(submitted.credit_limit,'142');
 s.dom.window.close();
});

for(const [tool,mode] of [['video-studio','text'],['video-studio','image'],['director','text']])test(tool+' '+mode+': removes only the static About credits and output section',async()=>{
 const s=await setup(tool,{mode}),d=s.w.document;
 assert.equal(d.querySelector('.studio-info'),null);
 assert.doesNotMatch(d.querySelector('main').textContent,/About credits and output/);
 assert.ok(d.querySelector('[role="status"]'));
 assert.ok(d.querySelector('[id$="-generate"],#directorGenerate').disabled);
 if(tool==='video-studio'){
  const retry=[...d.querySelectorAll('button')].find(b=>b.textContent==='Check availability');
  assert.ok(retry);
  assert.equal(retry.closest('[hidden]'),null);
  const before=s.calls.length;
  retry.click();await settle();
  assert.ok(s.calls.length>before,'Availability retry still works');
  assert.ok(d.querySelector('#video-review'));
 }
 assert.equal(s.calls.filter(c=>c.options.method==='POST').length,0);
 s.dom.window.close();
});

for(const tool of ['ad-studio','social-content'])test(tool+': existing other creator information is unchanged',async()=>{
 const s=await setup(tool);
 assert.equal(s.w.document.querySelector('.studio-info summary').textContent,'About credits and output');
 s.dom.window.close();
});

test('AI Voice help is visible at the bottom outside optional animation',async()=>{
 const s=await setup('video-studio',{mode:'talking',voiceOnly:true,standardOnly:true}),d=s.w.document;
 const main=d.querySelector('main'),help=main.querySelector('a[href="./creation-help.html#voice"]');
 assert.ok(help);
 assert.equal(help.parentNode,main);
 assert.equal(help,main.lastElementChild);
 assert.equal(help.closest('[hidden]'),null);
 assert.ok(d.querySelector('#voice-review'));
 assert.equal(s.calls.filter(c=>c.options.method==='POST').length,0);
 s.dom.window.close();
});

test('AI Director hides Signed in and Refresh row after authentication; other tools retain it',async()=>{
 const s=await setup('director',{available:true}),d=s.w.document;
 const row=d.querySelector('.studio-account');
 assert.equal(row.hidden,true);
 assert.equal(row.querySelector('button:last-child').textContent,'Refresh');
 assert.ok(d.querySelector('#directorGenerate'));
 assert.equal(d.querySelector('#directorGenerate').disabled,false);
 assert.equal(s.calls.filter(c=>c.url.endsWith('/status')).length,1);
 s.setOwner(null);s.w.dispatchEvent(new s.w.Event('nene-auth-changed'));await settle();
 assert.equal(row.hidden,false);
 assert.equal(row.querySelector('button').hidden,false);
 assert.equal(d.querySelector('#directorGenerate').disabled,true);
 s.setOwner(OWNER);s.w.dispatchEvent(new s.w.Event('nene-auth-changed'));await settle();
 assert.equal(row.hidden,true);
 assert.equal(d.querySelector('#directorGenerate').disabled,false);
 assert.equal(s.calls.filter(c=>c.options.method==='POST').length,0);
 s.dom.window.close();
 for(const tool of ['ad-studio','social-content']){
  const other=await setup(tool);
  assert.equal(other.w.document.querySelector('.studio-account').hidden,false);
  other.dom.window.close();
 }
});

for(const [tool,mode,voiceOnly] of [['video-studio','text',false],['video-studio','image',false],['video-studio','talking',true],['ad-studio','text',false],['social-content','text',false],['director','text',false]])test(tool+' '+mode+': primary workspace arrow returns to Create rather than Home',async()=>{
 const s=await setup(tool,{mode,voiceOnly});let route='';
 s.w.renderCreateHub=()=>{route='create';};s.w.renderHome=()=>{route='home';};
 s.w.document.querySelector('.toolhead .back').click();
 assert.equal(route,'create');
 assert.equal(s.calls.filter(c=>c.options.method==='POST').length,0);
 s.dom.window.close();
});

for(const [tool,prefix] of [['ad-studio','ad'],['social-content','social']]) test(tool+' exposes a new 30-second quote only when the provider supports it',async()=>{
 const s=await setup(tool,{available:true,standardOnly:true,long:true}),d=s.w.document;
 try{
  const select=d.getElementById(prefix+'-duration');
  assert.deepEqual([...select.options].map(o=>o.value),['6','8','10','20','30']);
  select.value='30';select.dispatchEvent(new s.w.Event('change',{bubbles:true}));
  for(const [name,value] of Object.entries({product:'Cake',audience:'Families',benefit:'Fresh cake',cta:'Order today',idea:'A family decorating a cake'})){const field=d.querySelector('[name="'+name+'"]');if(field)field.value=value;}
  d.getElementById(prefix+'-review').click();await settle();
  const quote=s.calls.find(c=>c.url.endsWith('/pricing/quote'));
  assert.equal(JSON.parse(quote.options.body).duration,30);
  assert.equal(JSON.parse(quote.options.body).resolution,'480p');
  assert.equal(s.calls.filter(c=>c.url.endsWith('/api/generations')).length,0);
 }finally{s.dom.window.close();}
});
test('AI Director offers four 30-second scenes for a two-minute production plan',async()=>{
 const s=await setup('director',{available:true,long:true}),d=s.w.document;
 try{
  assert.deepEqual([...d.getElementById('directorDuration').options].map(o=>o.value),['6','8','10','20','30']);
  d.getElementById('directorDuration').value='30';d.getElementById('directorScenes').value='4';
  assert.equal(Number(d.getElementById('directorDuration').value)*Number(d.getElementById('directorScenes').value),120);
  assert.equal(s.calls.filter(c=>c.options.method==='POST').length,0);
 }finally{s.dom.window.close();}
});
