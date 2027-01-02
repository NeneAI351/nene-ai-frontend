const {test}=require('node:test'),assert=require('node:assert/strict');
const {JSDOM}=require('jsdom'),fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../video-studio.js'),'utf8');
const USER='11111111-1111-4111-8111-111111111111',JOB='22222222-2222-4222-8222-222222222222',ASSET='33333333-3333-4333-8333-333333333333';
test('completed video offers an in-app report with its owner and durable ID, never the signed URL',async()=>{
 const s=await setup();let context;s.w.neneOpenOutputReport=value=>{context=value;};
 await review(s);s.w.document.getElementById('video-generate').click();await settle();
 const report=[...s.w.document.querySelectorAll('button')].find(n=>n.textContent==='Report AI content');assert.ok(report);report.click();
 assert.equal(context.kind,'video');assert.equal(context.id,JOB);assert.equal(context.owner,USER);assert.equal(Object.keys(context).length,3);s.dom.window.close();
});
async function settle(){for(let i=0;i<20;i++)await new Promise(r=>setImmediate(r));}
async function setup({mode='text',enabled=true,fail=false,pending=null,privateImage=true,speechPending=null,voiceOnly=false,standardOnly=false,primary=true,backup=false,long=false,wallet=800,imageTimeout=false}={}){
 const dom=new JSDOM('<div id="screen"></div>',{url:'https://nene.test',runScripts:'outside-only'}),w=dom.window;let owner=USER;const calls=[];
 w.setNav=()=>{};w.renderHome=()=>{};w.toast=()=>{};w.neneOpenAuth=()=>{};w.neneRequireAccount=async()=>!!owner;w.neneAuthGetUserId=async()=>owner;w.neneAuthGetAccessToken=async()=>owner?'x.'+Buffer.from(JSON.stringify({sub:owner})).toString('base64url')+'.x':null;w.NENE_DIRECTOR_CONFIG={backendUrl:'https://api.test'};w.credits=800;
 if(speechPending)w.localStorage.setItem(`nene_video_talking_speech_pending_v1:${USER}`,JSON.stringify(speechPending));
 if(pending)w.localStorage.setItem(`nene_video_${mode}_pending_v1:${USER}`,JSON.stringify(pending));
 w.fetch=async(url,options={})=>{calls.push({url,options});let data;if(url.endsWith('/api/providers'))data={providers:[{id:'ltx',available:primary},{id:'magic-hour',available:backup}]};else if(url.endsWith('/api/speech/availability'))data={accepting_requests:enabled};else if(url.endsWith('/api/speech/quote'))data={recommended_credits:5};else if(url.endsWith('/api/speech/generations')){if(fail)throw Error('Connection lost');data={generation_id:JOB};}else if(url.includes('/api/speech/generations/'))data={status:'succeeded',audio:{private:true,source_audio_id:ASSET,duration_seconds:6.4,billable_seconds:7,can_animate:true,url:'https://private.test/voice.wav?temporary-link'}};else if(url.endsWith('/api/generation-availability'))data={accepting_requests:enabled,generate_audio_supported:true,talking_character_supported:true,...(long?{video_durations:{'magic-hour':[6,8,10,20,30],ltx:[6,8,10]}}:{})};else if(url.endsWith('/api/pricing/quote'))data={recommended_credits:120};else if(url.endsWith('/api/wallet/paid'))data={video_available_credits:String(wallet),paid_available_credits:String(wallet),free_generation:false};else if(url.endsWith('/api/speech-assets'))data={private:true,source_audio_id:ASSET,duration_seconds:6.4,billable_seconds:7};else if(url.endsWith('/api/image-upload')){if(imageTimeout)throw new w.DOMException('Timed out','AbortError');data={private:privateImage,source_image_id:ASSET,image_url:'https://public.test/image.png'};}else if(url.endsWith('/api/generations')){if(fail)throw Error('Connection lost');data={generation_id:JOB};}else if(url.endsWith('/media-url'))data={url:'https://private.test/video.mp4?temporary-link'};else data={generation:{status:'succeeded'}};return {ok:true,status:200,json:async()=>data};};
 w.NENE_STANDARD_VIDEO_ONLY=standardOnly;
 w.eval(source);await w.neneOpenVideoStudio(mode,{voiceOnly});
 return {dom,w,calls,setOwner:id=>{owner=id;w.dispatchEvent(new w.Event('nene-auth-changed'));}};
}
const submissions=s=>s.calls.filter(c=>c.url.endsWith('/api/generations'));
async function review(s){s.w.document.getElementById('prompt').value='A blue bird flying above a quiet river.';s.w.document.getElementById('video-review').click();await settle();}
test('branded choices replace native provider menus and expose only verified durations/resolutions',async()=>{
 const s=await setup(),d=s.w.document;assert.equal(d.getElementById('neneProvider'),null);assert.ok([...d.querySelectorAll('select')].every(e=>e.hidden||e.id==='video-provider'));assert.deepEqual([...d.getElementById('neneDuration').options].map(o=>o.value),['6','8','10']);assert.deepEqual([...d.getElementById('neneResolution').options].map(o=>o.value),['720p','1080p']);assert.match(d.body.textContent,/LTX · Primary/);assert.equal(d.querySelector('#video-provider option[value="magic-hour"]').disabled,true);assert.match(d.body.textContent,/Watermark-free export is not guaranteed/);
 d.getElementById('choice-duration').click();assert.equal(d.querySelector('[role=dialog]').getAttribute('aria-modal'),'true');const ten=[...d.querySelectorAll('[role=radio]')].find(b=>b.textContent==='10 seconds');ten.click();assert.equal(d.getElementById('neneDuration').value,'10');assert.equal(d.querySelector('[role=dialog]'),null);assert.equal(d.activeElement.id,'choice-duration');s.dom.window.close();
});
test('reviewed price is required and durable submission carries the exact settings',async()=>{
 const s=await setup();await review(s);assert.equal(submissions(s).length,0);assert.match(s.w.document.getElementById('video-generate').textContent,/120 paid credits/);s.w.document.getElementById('video-generate').click();s.w.document.getElementById('video-generate').click();await settle();assert.equal(submissions(s).length,1);const body=JSON.parse(submissions(s)[0].options.body);assert.equal(body.generate_audio,true);assert.equal(body.type,'text-to-video');assert.equal(body.credit_limit,'120');assert.equal(body.duration,6);assert.equal(body.resolution,'720p');assert.equal(body.aspect_ratio,'16:9');assert.equal(body.provider,'ltx');assert.equal(s.calls.some(c=>c.url.endsWith('/api/generate')),false);assert.equal(s.w.credits,800);assert.equal(s.w.document.querySelector('#video-output video'),null);assert.equal(s.calls.some(c=>c.url.endsWith('/media-url')),false);assert.ok(!Object.values(s.w.localStorage).some(v=>String(v).includes('temporary-link')));s.dom.window.close();
});
test('changing a branded option invalidates the reviewed price and keyboard dismissal restores focus',async()=>{
 const s=await setup();await review(s);const d=s.w.document;d.getElementById('choice-resolution').click();[...d.querySelectorAll('[role=radio]')].find(b=>b.textContent==='1080p').click();assert.equal(d.getElementById('video-generate').disabled,true);d.getElementById('choice-style').click();d.querySelector('[role=dialog]').dispatchEvent(new s.w.KeyboardEvent('keydown',{key:'Escape',bubbles:true}));assert.equal(d.querySelector('[role=dialog]'),null);assert.equal(d.activeElement.id,'choice-style');s.dom.window.close();
});
test('uncertain submissions survive reopening and reuse the exact request and reviewed limit',async()=>{
 const first=await setup({fail:true});await review(first);first.w.document.getElementById('video-generate').click();await settle();const pending=JSON.parse(first.w.localStorage.getItem(`nene_video_text_pending_v1:${USER}`));assert.ok(pending.key);first.dom.window.close();const next=await setup({pending});assert.equal(next.w.document.getElementById('prompt').disabled,true);next.w.document.getElementById('video-generate').click();await settle();assert.equal(submissions(next)[0].options.headers['Idempotency-Key'],pending.key);assert.deepEqual(JSON.parse(submissions(next)[0].options.body),pending.payload);next.dom.window.close();
});
async function image(s){const input=s.w.document.getElementById('video-source');const file=new s.w.File(['image'],'source.png',{type:'image/png'});Object.defineProperty(input,'files',{value:[file]});s.w.FileReader=class{readAsDataURL(){this.result='data:image/png;base64,iVBORw0KGgo=';this.onload();}};s.w.Image=class{set src(value){queueMicrotask(()=>this.onload());}};await input.onchange();}
test('image generation requires a confirmed private asset ID and never persists image bytes or public URLs',async()=>{
 const s=await setup({mode:'image'});await image(s);await review(s);s.w.document.getElementById('video-generate').click();await settle();const body=JSON.parse(submissions(s)[0].options.body);assert.equal(body.type,'image-to-video');assert.equal(body.source_image_id,ASSET);assert.equal(body.image_url,undefined);assert.ok(!Object.values(s.w.localStorage).some(v=>String(v).includes('data:image')||String(v).includes('public.test')));s.dom.window.close();
});
test('unconfirmed private uploads and disabled launch state cannot submit paid video work',async()=>{
 const s=await setup({mode:'image',privateImage:false});await image(s);await review(s);s.w.document.getElementById('video-generate').click();await settle();assert.equal(submissions(s).length,0);assert.match(s.w.document.getElementById('video-message').textContent,/private image upload/);s.dom.window.close();const disabled=await setup({enabled:false});await review(disabled);assert.equal(disabled.w.document.getElementById('video-generate').disabled,true);assert.equal(submissions(disabled).length,0);disabled.dom.window.close();
});
test('account changes discard visible prompts, image previews, job lists and open choice sheets',async()=>{
 const s=await setup({mode:'image'});await image(s);await review(s);s.w.document.getElementById('choice-style').click();s.setOwner(null);assert.equal(s.w.document.getElementById('prompt').value,'');assert.equal(s.w.document.getElementById('video-generate').disabled,true);assert.equal(s.w.document.querySelector('[role=dialog]'),null);assert.equal(s.w.document.querySelector('img').getAttribute('src'),null);assert.equal(s.w.document.getElementById('video-jobs'),null);s.dom.window.close();
});
test('sound choice and description reach the reviewed request and silent selection invalidates pricing',async()=>{
 const s=await setup();const d=s.w.document;d.getElementById('video-sound').value='Birdsong and river water';await review(s);d.getElementById('video-generate').click();await settle();let body=JSON.parse(submissions(s)[0].options.body);assert.equal(body.generate_audio,true);assert.match(body.prompt,/Sound direction: Birdsong and river water/);s.dom.window.close();
 const silent=await setup();await review(silent);silent.w.document.getElementById('choice-audio').click();[...silent.w.document.querySelectorAll('[role=radio]')].find(b=>b.textContent==='Silent').click();assert.equal(silent.w.document.getElementById('video-generate').disabled,true);assert.equal(silent.w.document.getElementById('video-sound').disabled,true);silent.w.document.getElementById('video-review').click();await settle();silent.w.document.getElementById('video-generate').click();await settle();body=JSON.parse(submissions(silent)[0].options.body);assert.equal(body.generate_audio,false);assert.doesNotMatch(body.prompt,/Sound direction:/);silent.dom.window.close();
});

test('typed dialogue creates an approved voice track before audio-driven animation',async()=>{
 const s=await setup({mode:'talking'});await image(s);const d=s.w.document;d.getElementById('talking-dialogue').value='Welcome to NENE AI.';await voiceTrack(s);await review(s);d.getElementById('video-generate').click();await settle();const body=JSON.parse(submissions(s)[0].options.body);assert.equal(body.type,'audio-to-video');assert.equal(body.source_audio_id,ASSET);assert.equal(body.generate_audio,true);assert.match(body.prompt,/Welcome to NENE AI/);assert.match(body.prompt,/mouth visible/);assert.match(d.body.textContent,/Listen and approve the speech/);s.dom.window.close();
});
async function recording(s){const d=s.w.document;d.querySelector('[data-choice-for="speechMode"]').click();[...d.querySelectorAll('[role=radio]')].find(n=>n.textContent==='Upload voice recording').click();const input=d.getElementById('talking-recording'),file=new s.w.File(['voice'],'speech.wav',{type:'audio/wav'});Object.defineProperty(input,'files',{value:[file]});s.w.FileReader=class{readAsDataURL(){this.result='data:audio/wav;base64,UklGRg==';this.onload();}};await input.onchange();}
test('uploaded speech uses the validated full recording length and private IDs',async()=>{
 const s=await setup({mode:'talking'});await image(s);await recording(s);await review(s);const quote=JSON.parse(s.calls.find(c=>c.url.endsWith('/api/pricing/quote')).options.body);assert.equal(quote.duration,7);s.w.document.getElementById('video-generate').click();await settle();const body=JSON.parse(submissions(s)[0].options.body);assert.equal(body.type,'audio-to-video');assert.equal(body.source_audio_id,ASSET);assert.equal(body.source_image_id,ASSET);assert.equal(body.duration,7);assert.ok(!Object.values(s.w.localStorage).some(v=>String(v).includes('data:audio')));s.dom.window.close();
});
test('uncertain talking-character submissions preserve the recording ID, reviewed limit and key',async()=>{
 const first=await setup({mode:'talking',fail:true});await image(first);await recording(first);await review(first);first.w.document.getElementById('video-generate').click();await settle();const pending=JSON.parse(first.w.localStorage.getItem(`nene_video_talking_pending_v1:${USER}`));first.dom.window.close();const next=await setup({mode:'talking',pending});next.w.document.getElementById('video-generate').click();await settle();assert.deepEqual(JSON.parse(submissions(next)[0].options.body),pending.payload);assert.equal(submissions(next)[0].options.headers['Idempotency-Key'],pending.key);next.dom.window.close();
});

async function voiceTrack(s){const d=s.w.document;d.querySelector('[data-choice-for="ttsVoice"]').click();[...d.querySelectorAll('[role=radio]')].find(n=>n.textContent==='Anne Hathaway').click();d.getElementById('voice-review').click();await settle();assert.equal(d.getElementById('voice-generate').disabled,false);d.getElementById('voice-generate').click();await settle();d.getElementById('voice-approve').click();await settle();}
test('typed dialogue cannot fall back to generating guessed speech in a video request',async()=>{const s=await setup({mode:'talking'});await image(s);s.w.document.getElementById('talking-dialogue').value='Hello there';await review(s);assert.equal(s.w.document.getElementById('video-generate').disabled,true);assert.equal(submissions(s).length,0);assert.match(s.w.document.getElementById('video-message').textContent,/voice track/);s.dom.window.close();});
test('voice and video have separate reviewed prices and approval does not generate video automatically',async()=>{const s=await setup({mode:'talking'});await image(s);s.w.document.getElementById('talking-dialogue').value='Welcome home.';await voiceTrack(s);assert.equal(submissions(s).length,0);const tts=s.calls.find(c=>c.url.endsWith('/api/speech/generations'));assert.deepEqual(JSON.parse(tts.options.body),{text:'Welcome home.',voice:'Anne Hathaway',credit_limit:'5'});assert.ok(tts.options.headers['Idempotency-Key']);assert.ok(!Object.values(s.w.localStorage).some(v=>String(v).includes('temporary-link')));await review(s);assert.match(s.w.document.getElementById('video-generate').textContent,/120 paid credits/);s.dom.window.close();});

test('lost voice responses recover the same script, voice, spending limit and request key',async()=>{const first=await setup({mode:'talking',fail:true});const d=first.w.document;d.getElementById('talking-dialogue').value='Welcome home.';d.querySelector('[data-choice-for="ttsVoice"]').click();[...d.querySelectorAll('[role=radio]')].find(n=>n.textContent==='Anne Hathaway').click();d.getElementById('voice-review').click();await settle();d.getElementById('voice-generate').click();await settle();const pending=JSON.parse(first.w.localStorage.getItem(`nene_video_talking_speech_pending_v1:${USER}`));assert.ok(pending.key);first.dom.window.close();const next=await setup({mode:'talking',speechPending:pending});next.w.document.getElementById('voice-review').click();await settle();next.w.document.getElementById('voice-generate').click();await settle();const call=next.calls.find(c=>c.url.endsWith('/api/speech/generations'));assert.equal(call.options.headers['Idempotency-Key'],pending.key);assert.deepEqual(JSON.parse(call.options.body),pending.body);assert.equal(submissions(next).length,0);next.dom.window.close();});
test('editing approved dialogue blocks video until the new speech is generated and approved',async()=>{const s=await setup({mode:'talking'});await image(s);const d=s.w.document;d.getElementById('talking-dialogue').value='Welcome home.';await voiceTrack(s);d.getElementById('talking-dialogue').value='A different sentence.';d.getElementById('talking-dialogue').dispatchEvent(new s.w.Event('input',{bubbles:true}));await review(s);assert.equal(d.getElementById('video-generate').disabled,true);assert.equal(submissions(s).length,0);s.dom.window.close();});

test('AI Voice card opens a voice-first screen with no required image or automatic generation',async()=>{
 const s=await setup();await s.w.openFeature('voice');await settle();const d=s.w.document;
 assert.equal(d.querySelector('h1').textContent,'AI Voice');assert.equal(d.getElementById('voice-animation').open,false);assert.ok(d.getElementById('video-source').closest('#voice-animation'));
 assert.equal(d.getElementById('talking-dialogue').closest('#voice-animation'),null);assert.equal(d.getElementById('voice-review').closest('#voice-animation'),null);
 assert.equal(s.calls.filter(c=>c.options.method==='POST').length,0);s.dom.window.close();
});
test('standalone voice creates previews and download links without an image, and refresh never buys another track',async()=>{
 const s=await setup({mode:'talking',voiceOnly:true}),d=s.w.document;d.getElementById('talking-dialogue').value='Welcome to NENE AI.';await voiceTrack(s);
 assert.equal(s.calls.filter(c=>c.url.endsWith('/api/image-upload')).length,0);assert.equal(submissions(s).length,0);assert.ok(d.querySelector('#voice-output audio'));
 const download=d.getElementById('voice-download');assert.equal(download.protocol,'https:');assert.equal(download.rel,'noopener noreferrer');assert.equal(download.download,'nene-ai-voice.wav');
 assert.equal(d.getElementById('voice-animation').open,true);const count=s.calls.filter(c=>c.url.endsWith('/api/speech/generations')).length;
 [...d.querySelectorAll('#voice-output button')].find(b=>b.textContent==='Refresh voice link').click();await settle();assert.equal(s.calls.filter(c=>c.url.endsWith('/api/speech/generations')).length,count);assert.equal(submissions(s).length,0);s.dom.window.close();
});
test('voice launch lock is visible on opening and review cannot bypass it',async()=>{
 const s=await setup({mode:'talking',voiceOnly:true,enabled:false}),d=s.w.document;assert.match(d.getElementById('voice-message').textContent,/not enabled/);
 d.getElementById('talking-dialogue').value='Hello there';d.querySelector('[data-choice-for="ttsVoice"]').click();[...d.querySelectorAll('[role=radio]')].find(b=>b.textContent==='Anne Hathaway').click();
 d.getElementById('voice-review').click();await settle();assert.equal(d.getElementById('voice-generate').disabled,true);d.getElementById('voice-generate').click();await settle();assert.equal(s.calls.filter(c=>c.url.endsWith('/api/speech/generations')).length,0);s.dom.window.close();
});
test('voice preview errors explain how to reopen the saved track without another paid submission',async()=>{
 const s=await setup({mode:'talking',voiceOnly:true}),d=s.w.document;d.getElementById('talking-dialogue').value='Hello there';await voiceTrack(s);const count=s.calls.filter(c=>c.options.method==='POST').length;
 d.querySelector('#voice-output audio').onerror();assert.match(d.getElementById('voice-message').textContent,/no new voice/);assert.equal(s.calls.filter(c=>c.options.method==='POST').length,count);s.dom.window.close();
});

test('a restored voice retry shows its exact saved script and preset before the user confirms it',async()=>{
 const pending={key:'saved-voice-key',body:{text:'Keep this exact script.',voice:'Morgan Freeman',credit_limit:'5'}};
 const s=await setup({mode:'talking',voiceOnly:true,speechPending:pending}),d=s.w.document;
 assert.equal(d.getElementById('talking-dialogue').value,pending.body.text);assert.equal(d.querySelector('[data-choice-for="ttsVoice"]').textContent,pending.body.voice);assert.match(d.getElementById('voice-script-count').textContent,/saved request/);assert.equal(s.calls.filter(c=>c.options.method==='POST').length,0);s.dom.window.close();
});

test('voice preset picker excludes the empty placeholder and focuses a valid preset',async()=>{const s=await setup({mode:'talking',voiceOnly:true}),d=s.w.document;d.querySelector('[data-choice-for="ttsVoice"]').click();const options=[...d.querySelectorAll('[role=radio]')];assert.deepEqual(options.map(n=>n.textContent),['Anne Hathaway','Morgan Freeman','David Attenborough']);assert.equal(d.activeElement,options[0]);s.dom.window.close();});

test('backup selection requires its own review and pins the selected model',async()=>{
 const s=await setup({backup:true}),d=s.w.document;await review(s);const engine=d.getElementById('video-provider');engine.value='magic-hour';engine.dispatchEvent(new s.w.Event('change',{bubbles:true}));assert.equal(d.getElementById('video-generate').disabled,true);assert.equal(submissions(s).length,0);await review(s);d.getElementById('video-generate').click();await settle();const body=JSON.parse(submissions(s)[0].options.body);assert.equal(body.provider,'magic-hour');assert.equal(body.model,'minimax-h3');assert.equal(body.credit_limit,'120');s.dom.window.close();
});
test('a disabled backup cannot produce a reviewed request',async()=>{
 const s=await setup(),d=s.w.document,engine=d.getElementById('video-provider');engine.value='magic-hour';engine.dispatchEvent(new s.w.Event('change',{bubbles:true}));await review(s);assert.equal(submissions(s).length,0);assert.equal(s.calls.filter(c=>c.url.endsWith('/api/pricing/quote')).length,0);assert.equal(d.getElementById('video-generate').disabled,true);s.dom.window.close();
});
test('backup image requests match the source and signing out resets the engine options',async()=>{
 const s=await setup({mode:'image',backup:true}),d=s.w.document;await image(s);const engine=d.getElementById('video-provider');engine.value='magic-hour';engine.dispatchEvent(new s.w.Event('change',{bubbles:true}));assert.equal(d.querySelector('[data-choice-for="ratio"]').textContent,'Match source image');await review(s);d.getElementById('video-generate').click();await settle();const body=JSON.parse(submissions(s)[0].options.body);assert.equal(body.aspect_ratio,null);assert.equal(body.source_image_id,ASSET);assert.equal(body.provider,'magic-hour');s.setOwner(null);assert.equal(engine.value,'ltx');assert.equal(d.querySelector('[data-choice-for="ratio"]').textContent,'16:9 · Landscape');assert.equal(engine.options[1].disabled,true);s.dom.window.close();
});
test('a pending backup retry retains its provider and key after the backup is locked',async()=>{
 const first=await setup({backup:true,fail:true}),d=first.w.document;d.getElementById('video-provider').value='magic-hour';d.getElementById('video-provider').dispatchEvent(new first.w.Event('change',{bubbles:true}));await review(first);d.getElementById('video-generate').click();await settle();const previous=submissions(first)[0],pending=JSON.parse(first.w.localStorage.getItem(`nene_video_text_pending_v1:${USER}`));first.dom.window.close();const retry=await setup({pending,backup:false});assert.equal(retry.w.document.getElementById('video-provider').disabled,true);retry.w.document.getElementById('video-generate').click();await settle();assert.equal(submissions(retry)[0].options.body,previous.options.body);assert.equal(submissions(retry)[0].options.headers['Idempotency-Key'],previous.options.headers['Idempotency-Key']);retry.dom.window.close();
});

test('finished image videos play in My Creations and Image to Video offers Nene Prompt Helper',async()=>{
 const s=await setup({mode:'image'}),d=s.w.document;
 let enhanced=null;s.w.enhanceNenePrompt=mode=>{enhanced=mode;};
 [...d.querySelectorAll('button')].find(button=>button.textContent.includes('Nene Prompt Helper')).click();
 assert.equal(enhanced,'image');
 const root=d.createElement('div');d.getElementById('screen').replaceChildren(root);
 const requests=[];
 s.w.fetch=async(url,options)=>{
  requests.push({url,options});
  const data=url.endsWith('/media-url')?{url:'https://private.test/video.mp4?temporary-link'}:{videos:[{id:JOB,generation_type:'image-to-video',title:'Smile and wave Production preferences: style'}]};
  return {ok:true,json:async()=>data};
 };
 let played=false;s.w.HTMLMediaElement.prototype.play=async()=>{played=true;};
 await s.w.neneLoadFinishedVideos(root);await settle();
 const video=root.querySelector('video');
 assert.equal(video.getAttribute('aria-label'),'Smile and wave');
 assert.match(video.src,/^https:\/\/private\.test/);
 [...root.querySelectorAll('button')].find(button=>button.textContent.includes('Play video')).click();
 await settle();
 assert.equal(played,true);
 assert.equal(root.isConnected,true);
 assert.ok(requests.every(({options})=>!options.method));
 s.dom.window.close();
});

test('image resolution menu routes 480p to MiniMax and reviews the six-second price before submission',async()=>{
 const s=await setup({mode:'image',backup:true}),d=s.w.document;
 await image(s);
 d.getElementById('choice-resolution').click();
 const low=[...d.querySelectorAll('[role=radio]')].find(option=>option.textContent==='480p');
 assert.ok(low);
 low.click();
 await review(s);
 const quote=JSON.parse(s.calls.find(call=>call.url.endsWith('/api/pricing/quote')).options.body);
 assert.deepEqual(quote,{provider:'magic-hour',model:'minimax-h3',resolution:'480p',duration:6});
 assert.equal(submissions(s).length,0);
 s.dom.window.close();
});

test('accepted video shows progress and links straight to Videos without resubmitting',async()=>{
 const s=await setup(),d=s.w.document,original=s.w.fetch;
 s.w.fetch=async(url,options)=>url.endsWith('/api/generations/'+JOB)
   ?{ok:true,json:async()=>({generation:{status:'processing'}})}:original(url,options);
 let destination;s.w.renderCreations=category=>{destination=category;};
 await review(s);
 d.getElementById('video-generate').click();await settle();
 assert.match(d.getElementById('video-message').textContent,/Creating your video.*My Creations → Videos/);
 [...d.querySelectorAll('button')].find(button=>button.textContent==='Go to My Creations').click();
 assert.equal(destination,'videos');assert.equal(submissions(s).length,1);
 s.dom.window.close();
});

test('Videos updates a queued card and refreshes finished videos on completion',async()=>{
 const s=await setup(),d=s.w.document,root=d.createElement('div'),finished=d.createElement('div');
 finished.id='neneFinishedVideos';d.body.append(root,finished);
 s.w.localStorage.setItem('nene_video_image_jobs_v1:'+USER,JSON.stringify([{id:JOB,title:'Bird in flight'}]));
 let status='queued',next,loaded;
 const schedule=s.w.setTimeout.bind(s.w);
 s.w.setTimeout=(fn,ms,...args)=>ms===10000?(next=fn,1):schedule(fn,ms,...args);
 s.w.fetch=async()=>({ok:true,json:async()=>({generation:{status}})});
 s.w.neneLoadFinishedVideos=async target=>{loaded=target;};
 await s.w.neneLoadPendingVideos(root);
 assert.match(root.textContent,/Queued/);
 status='processing';await next();
 assert.match(root.textContent,/Creating your video/);
 status='succeeded';await next();
 assert.equal(loaded,finished);assert.equal(root.querySelector('article'),null);
 s.dom.window.close();
});

test('failed video leaves Pending and remains visible under Failed or cancelled videos',async()=>{
 const s=await setup(),d=s.w.document,root=d.createElement('div'),stopped=d.createElement('section');
 stopped.id='neneStoppedVideos';stopped.hidden=true;stopped.innerHTML='<div class="list"></div>';
 d.body.append(root,stopped);
 s.w.localStorage.setItem('nene_video_image_jobs_v1:'+USER,JSON.stringify([{id:JOB,title:'Bird in flight'}]));
 s.w.fetch=async()=>({ok:true,json:async()=>({generation:{status:'failed'}})});
 await s.w.neneLoadPendingVideos(root);
 assert.match(root.textContent,/No pending videos/);
 assert.equal(stopped.hidden,false);
 assert.match(stopped.textContent,/Bird in flight.*Video creation failed/);
 s.dom.window.close();
});

for(const seconds of [6,8,10]){
 test('Text-to-Video quotes and submits 480p at '+seconds+' seconds with Magic Hour',async()=>{
  const s=await setup({mode:'text',backup:true,primary:false}),d=s.w.document;
  try{
   assert.equal(d.getElementById('neneResolution').value,'480p');
   assert.equal(d.getElementById('choice-resolution').textContent,'480p');
   const duration=d.getElementById('neneDuration');
   duration.value=String(seconds);
   duration.dispatchEvent(new s.w.Event('change'));
   await review(s);
   const quote=JSON.parse(s.calls.find(call=>call.url.endsWith('/api/pricing/quote')).options.body);
   assert.deepEqual(quote,{provider:'magic-hour',model:'minimax-h3',resolution:'480p',duration:seconds});
   d.getElementById('video-generate').click();
   await settle();
   assert.equal(submissions(s).length,1);
   const payload=JSON.parse(submissions(s)[0].options.body);
   assert.equal(payload.type,'text-to-video');
   for(const [key,value] of Object.entries(quote))assert.equal(payload[key],value);
  }finally{s.dom.window.close();}
 });
}

for(const mode of ['text','image']){
 test(mode+' video reopens with a clean creation screen',async()=>{
  const s=await setup({mode}),w=s.w;
  w.localStorage.setItem('nene_video_'+mode+'_jobs_v1:'+USER,JSON.stringify([{id:JOB,title:'Past film'}]));
  await w.neneOpenVideoStudio(mode);
  const buttons=[...w.document.querySelectorAll('button')];
  assert.equal(buttons.find(b=>b.textContent==='Go to My Creations').hidden,true);
  assert.equal(buttons.find(b=>b.textContent==='Check latest video').hidden,true);
  assert.equal(w.document.querySelector('#video-output').childElementCount,0);
  s.dom.window.close();
 });
}

test('standard-only text and image creation use 480p when available', async () => {
 for (const mode of ['text','image']) {
  for (const backup of [true,false]) {
   const s=await setup({mode,backup,standardOnly:true});
   const d=s.w.document;
   assert.deepEqual([...d.querySelector('#neneResolution').options].map(o=>o.value),backup?['480p']:[]);
   assert.equal(d.querySelector('#video-review').disabled,!backup);
   if(backup)assert.equal(d.querySelector('#video-provider').value,'magic-hour');
   s.dom.window.close();
  }
 }
});

test('standard AI Voice offers the saved track to the 480p clip flow', async () => {
 const s=await setup({mode:'talking',voiceOnly:true,standardOnly:true});
 const d=s.w.document;
 assert.equal(d.getElementById('voice-animation').hidden,true);
 d.getElementById('talking-dialogue').value='Welcome to NENE AI.';
 let selection;
 s.w.neneOpenLipSync=options=>{selection=options;};
 const preset=d.querySelector('[data-choice-for="ttsVoice"]');
 preset.click();
 const choice=[...d.querySelectorAll('[role=radio]')].find(b=>b.textContent==='Morgan Freeman');
 choice.click();
 d.getElementById('voice-review').click();await settle();
 d.getElementById('voice-generate').click();await settle();
 const action=[...d.querySelectorAll('button')].find(b=>b.textContent==='Use voice with a 480p video');
 assert.ok(action);action.click();
 assert.equal(selection.resolution,'480p');
 assert.equal(selection.voiceId,ASSET);
 assert.equal(submissions(s).length,0);
 s.dom.window.close();
});

test('text video recovers a lost price response and preserves the sound direction', async()=>{
 const s=await setup({standardOnly:true,backup:true});
 try {
  const original=s.w.fetch;
  let quotes=0;
  s.w.fetch=async(url,options)=>{
   if(url.endsWith('/api/pricing/quote') && ++quotes===1)throw new TypeError('Failed to fetch');
   return original(url,options);
  };
  const d=s.w.document;
  d.getElementById('video-sound').value='Rain on the roof';
  await review(s);
  await new Promise(resolve=>setTimeout(resolve,500));
  assert.equal(quotes,2);
  assert.equal(submissions(s).length,0);
  d.getElementById('video-generate').click();
  await settle();
  assert.equal(submissions(s).length,1);
  assert.match(JSON.parse(submissions(s)[0].options.body).prompt,/Sound direction: Rain on the roof/);
 } finally {s.dom.window.close();}
});

test('AI Voice creator keeps its current output and sends saved-track navigation to My Creations',async()=>{
 const s=await setup({mode:'talking',voiceOnly:true}),w=s.w,d=w.document;
 let route;w.renderCreations=key=>{route=key;};
 assert.equal(d.querySelector('#voice-jobs'),null);
 assert.doesNotMatch(d.querySelector('main').textContent,/Saved voice tracks/);
 const saved=[...d.querySelectorAll('button')].find(b=>b.textContent==='Open AI Voice in My Creations');
 assert.ok(saved);saved.click();assert.equal(route,'voice');
 d.getElementById('talking-dialogue').value='Fresh voice';await voiceTrack(s);
 assert.ok(d.querySelector('#voice-output audio'),'The newly created voice still previews here');
 assert.equal(d.querySelector('#voice-jobs'),null);
 assert.equal(s.calls.filter(c=>c.url.endsWith('/api/speech/generations')&&c.options.method==='POST').length,1);
 s.dom.window.close();
});

test('AI Voice My Creations loads owner tracks, opens private preview and never submits paid work',async()=>{
 const s=await setup({mode:'talking',voiceOnly:true,standardOnly:true}),w=s.w,d=w.document;
 const calls=[],nextId='44444444-4444-4444-8444-444444444444';
 w.fetch=async(url,options={})=>{
  calls.push({url,options});
  if(url.includes('offset=0'))return {ok:true,json:async()=>({tracks:[{id:JOB,text:'A saved story',voice:'Morgan Freeman',status:'succeeded'}],next_offset:50})};
  if(url.includes('offset=50'))return {ok:true,json:async()=>({tracks:[{id:nextId,text:'Another narration',voice:'Anne Hathaway',status:'failed'}],next_offset:null})};
  return {ok:true,json:async()=>({status:'succeeded',audio:{private:true,source_audio_id:ASSET,duration_seconds:6,billable_seconds:6,can_animate:true,url:'https://private.test/voice.wav?temporary-link'}})};
 };
 const root=d.createElement('div');d.getElementById('screen').replaceChildren(root);
 await w.neneLoadSavedVoiceTracks(root);
 assert.equal(root.querySelector('form'),null);
 assert.match(root.textContent,/A saved story/);
 assert.match(root.textContent,/AI Voice · Morgan Freeman/);
 assert.equal(root.querySelector('audio'),null);
 root.querySelector('[data-voice-job="'+JOB+'"] button').click();await settle();
 assert.ok(root.querySelector('audio'));
 assert.equal(root.querySelector('#voice-download').download,'nene-ai-voice.wav');
 const lip=[...root.querySelectorAll('button')].find(b=>b.textContent==='Use voice with a 480p video');assert.ok(lip);
 let selected;w.neneOpenLipSync=opts=>{selected=opts;};lip.click();assert.equal(selected.voiceId,ASSET);
 [...root.querySelectorAll('button')].find(b=>b.textContent==='Load more voice tracks').click();await settle();
 assert.match(root.textContent,/Another narration/);
 assert.equal(calls.some(c=>c.options.method==='POST'),false);
 assert.equal(Object.values(w.localStorage).some(x=>x.includes('temporary-link')),false);
 s.dom.window.close();
});

test('AI Voice library discards delayed account results and old private previews on sign-out',async()=>{
 const s=await setup({mode:'talking',voiceOnly:true,standardOnly:true}),w=s.w,d=w.document;
 let release;w.fetch=async()=>{await new Promise(resolve=>release=resolve);return {ok:true,json:async()=>({tracks:[{id:JOB,text:'PRIVATE OLD SCRIPT',status:'succeeded'}],next_offset:null})};};
 const root=d.createElement('div');d.getElementById('screen').replaceChildren(root);
 const pending=w.neneLoadSavedVoiceTracks(root);await settle();assert.ok(release);
 s.setOwner(null);await settle();release();await pending;await settle();
 assert.doesNotMatch(root.textContent,/PRIVATE OLD SCRIPT/);
 assert.match(root.textContent,/Sign in to see your saved voice tracks/);
 assert.equal(root.querySelector('audio'),null);
 s.dom.window.close();
});

test('AI Voice library falls back to account-scoped legacy local track IDs while server list is unavailable',async()=>{
 const s=await setup({mode:'talking',voiceOnly:true}),w=s.w,d=w.document;
 w.localStorage.setItem('nene_video_talking_speech_jobs_v1:'+USER,JSON.stringify([{id:JOB,text:'Existing local narration',voice:'Anne Hathaway'}]));
 w.localStorage.setItem('nene_video_talking_speech_jobs_v1:someone-else',JSON.stringify([{id:ASSET,text:'OTHER PRIVATE SCRIPT'}]));
 w.fetch=async()=>({ok:false,status:503,json:async()=>({detail:'Unavailable'})});
 const root=d.createElement('div');d.getElementById('screen').replaceChildren(root);
 await w.neneLoadSavedVoiceTracks(root);
 assert.match(root.textContent,/Existing local narration/);
 assert.match(root.textContent,/Showing available tracks saved on this device/);
 assert.doesNotMatch(root.textContent,/OTHER PRIVATE SCRIPT/);
 s.dom.window.close();
});

for(const seconds of [20,30]) test('Text-to-Video sends exact '+seconds+'-second 480p provider quote and generation',async()=>{
 const s=await setup({mode:'text',backup:true,primary:false,standardOnly:true,long:true}),d=s.w.document;
 try{
  assert.deepEqual([...d.getElementById('neneDuration').options].map(o=>o.value),['6','8','10','20','30']);
  assert.deepEqual([...d.getElementById('neneResolution').options].map(o=>o.value),['480p']);
  d.getElementById('choice-duration').click();
  [...d.querySelectorAll('[role=radio]')].find(b=>b.textContent===seconds+' seconds').click();
  await review(s);
  const quote=JSON.parse(s.calls.find(c=>c.url.endsWith('/api/pricing/quote')).options.body);
  assert.equal(quote.duration,seconds);assert.equal(quote.provider,'magic-hour');assert.equal(submissions(s).length,0);
  d.getElementById('video-generate').click();await settle();
  assert.equal(submissions(s).length,1);
  const body=JSON.parse(submissions(s)[0].options.body);assert.equal(body.duration,seconds);assert.equal(body.credit_limit,'120');
 }finally{s.dom.window.close();}
});
test('Image-to-Video offers the longer engine-supported lengths, without offering HD',async()=>{
 const s=await setup({mode:'image',backup:true,primary:false,standardOnly:true,long:true});
 try{assert.deepEqual([...s.w.document.getElementById('neneDuration').options].map(o=>o.value),['6','8','10','20','30']);
 assert.deepEqual([...s.w.document.getElementById('neneResolution').options].map(o=>o.value),['480p']);assert.equal(submissions(s).length,0);}
 finally{s.dom.window.close();}
});


test('zero video credits stop an image request before sending the image, without a paid submission',async()=>{
 const s=await setup({mode:'image',wallet:0});await image(s);await review(s);s.w.document.getElementById('video-generate').click();await settle();
 assert.equal(s.calls.filter(c=>c.url.endsWith('/api/wallet/paid')).length,1);assert.equal(s.calls.filter(c=>c.url.endsWith('/api/image-upload')).length,0);assert.equal(submissions(s).length,0);
 assert.match(s.w.document.getElementById('video-message').textContent,/Not enough video credits.*120 credits and have 0/);assert.equal(s.w.document.getElementById('video-review').disabled,false);s.dom.window.close();
});
test('large gallery JPEG uses a bounded high-quality transport copy and a separate 120s upload deadline',async()=>{
 const s=await setup({mode:'image'}),w=s.w,d=w.document,input=d.getElementById('video-source');
 const file=new w.File([new Uint8Array(6513271)],'source.jpg',{type:'image/jpeg'});Object.defineProperty(input,'files',{value:[file]});
 const original='data:image/jpeg;base64,'+'A'.repeat(8684364),compressed='data:image/jpeg;base64,'+'B'.repeat(1200000);let draws=[],qualities=[],deadlines=[];
 w.FileReader=class{readAsDataURL(){this.result=original;this.onload();}};w.Image=class{naturalWidth=4000;naturalHeight=3000;set src(x){queueMicrotask(()=>this.onload());}};
 w.HTMLCanvasElement.prototype.getContext=function(){return {drawImage:(_,x,y,width,height)=>draws.push([width,height])};};w.HTMLCanvasElement.prototype.toDataURL=function(format,quality){qualities.push([format,quality]);return compressed;};
 const originalTimer=w.setTimeout.bind(w);w.setTimeout=(fn,ms,...args)=>{deadlines.push(ms);return originalTimer(fn,ms,...args);};
 await input.onchange();await review(s);d.getElementById('video-generate').click();await settle();
 assert.deepEqual(draws,[[1920,1440]]);assert.deepEqual(qualities,[['image/jpeg',0.9]]);assert.equal(d.querySelector('img[alt="Your source image"]').src,original);
 const upload=s.calls.find(c=>c.url.endsWith('/api/image-upload')),body=JSON.parse(upload.options.body);assert.equal(body.data_uri,compressed);assert.ok(deadlines.includes(120000));assert.ok(deadlines.includes(30000));
 assert.equal(submissions(s).length,1);assert.equal(JSON.parse(submissions(s)[0].options.body).source_image_id,ASSET);assert.ok(!Object.values(w.localStorage).some(x=>String(x).includes(original)||String(x).includes(compressed)));s.dom.window.close();
});
test('upload timeout preserves the chosen photo and never submits, reserves or retries a paid video',async()=>{
 const s=await setup({mode:'image',imageTimeout:true});await image(s);await review(s);s.w.document.getElementById('video-generate').click();await settle();const d=s.w.document;
 assert.equal(s.calls.filter(c=>c.url.endsWith('/api/image-upload')).length,1);assert.equal(submissions(s).length,0);assert.match(d.getElementById('video-message').textContent,/image upload took too long.*photo is still selected.*No video was submitted/i);assert.equal(d.getElementById('video-review').disabled,false);assert.equal(d.querySelector('img[alt="Your source image"]').style.display,'block');assert.equal(s.w.localStorage.getItem(`nene_video_image_pending_v1:${USER}`),null);s.dom.window.close();
});

async function downloadSetup(){
 const s=await setup(),d=s.w.document,root=d.createElement('div'),requests=[];
 d.getElementById('screen').replaceChildren(root);
 let n=0;s.w.fetch=async(url,options={})=>{
  requests.push({url,options});
  if(url.endsWith('/api/generations?include_expired=true'))return {ok:true,json:async()=>({videos:[{id:JOB,title:'My finished film'}]})};
  if(url.endsWith('/media-url'))return {ok:true,json:async()=>({url:'https://private.test/video.mp4?fresh='+(++n)})};
  return {ok:true,status:200,headers:{get:()=>null},blob:async()=>new s.w.Blob(['video bytes'],{type:'video/mp4'})};
 };
 await s.w.neneLoadFinishedVideos(root);await settle();
 const button=[...root.querySelectorAll('button')].find(b=>b.textContent==='Download video');
 assert.ok(button);
 return {...s,root,button,requests};
}
test('Android finished-video download uses a newly signed link and native save, without generating or charging again',async()=>{
 const s=await downloadSetup();let saved=[],created;
 s.w.URL.createObjectURL=blob=>{created=blob;return 'blob:https://nene.test/file';};s.w.URL.revokeObjectURL=()=>{};
 s.w.neneSave=(url,name)=>{saved.push({url,name});return true;};
 s.button.click();s.button.click();await settle();
 assert.deepEqual(saved,[{url:'blob:https://nene.test/file',name:'NENE-AI-'+JOB+'.mp4'}]);
 assert.equal(created.type,'video/mp4');assert.equal(created.size,11);
 assert.ok(s.requests.some(x=>x.url==='https://private.test/video.mp4?fresh=2'));
 assert.equal(s.root.querySelector('video').getAttribute('controlslist'),'nodownload');
 assert.equal(s.requests.filter(x=>x.url.endsWith('/media-url')).length,2);
 assert.ok(s.requests.every(x=>!x.options.method));
 assert.match(s.root.textContent,/Choose Downloads.*tap Save/);
 assert.equal(s.button.disabled,false);
 s.dom.window.close();
});
test('busy Android bridge does not navigate externally or claim a completed download',async()=>{
 const s=await downloadSetup();s.w.URL.createObjectURL=()=> 'blob:https://nene.test/file';s.w.URL.revokeObjectURL=()=>{};s.w.neneSave=()=>false;
 s.button.click();await settle();
 assert.match(s.root.textContent,/Another download may be in progress/);assert.equal(s.button.disabled,false);
 s.dom.window.close();
});
test('website downloads a validated MP4 as a local blob with no credentials sent to storage',async()=>{
 const s=await downloadSetup();let clicked,created;
 s.w.URL.createObjectURL=blob=>{created=blob;return 'blob:https://nene.test/file';};s.w.URL.revokeObjectURL=()=>{};
 s.w.HTMLAnchorElement.prototype.click=function(){clicked={href:this.href,name:this.download};};
 s.button.click();await settle();
 assert.equal(created.type,'video/mp4');assert.equal(created.size,11);
 assert.deepEqual(clicked,{href:'blob:https://nene.test/file',name:'NENE-AI-'+JOB+'.mp4'});
 const media=s.requests.find(x=>x.url==='https://private.test/video.mp4?fresh=2');
 assert.equal(media.options.credentials,'omit');assert.equal(media.options.referrerPolicy,'no-referrer');assert.equal(media.options.headers,undefined);
 assert.match(s.root.textContent,/Download started/);s.dom.window.close();
});
test('failed storage response is retryable without extra credits or a fake download',async()=>{
 const s=await downloadSetup();const orig=s.w.fetch;let created=false;
 s.w.URL.createObjectURL=()=>{created=true;return 'blob:https://nene.test/file';};
 s.w.fetch=async(url,opts)=>url.startsWith('https://private.test')?{ok:false,status:403}:orig(url,opts);
 s.button.click();await settle();
 assert.equal(created,false);assert.equal(s.button.disabled,false);assert.match(s.root.textContent,/No extra credits are charged/);
 s.dom.window.close();
});
test('account switch while retrieving a fresh link cannot save another account video',async()=>{
 const s=await downloadSetup();let saved=false;const orig=s.w.fetch;
 s.w.neneSave=()=>{saved=true;return true;};
 s.w.fetch=async(url,opts)=>{const response=await orig(url,opts);if(url.endsWith('/media-url'))s.setOwner(null);return response;};
 s.button.click();await settle();assert.equal(saved,false);s.dom.window.close();
});


test('expired link is replaced once, then the native picker receives only validated local bytes',async()=>{
 const s=await downloadSetup();const orig=s.w.fetch;let saved=[],attempts=[];
 s.w.URL.createObjectURL=blob=>{assert.equal(blob.size,11);assert.equal(blob.type,'video/mp4');return 'blob:https://nene.test/fresh';};s.w.URL.revokeObjectURL=()=>{};
 s.w.neneSave=(url,name)=>{saved.push({url,name});return true;};
 s.w.fetch=async(url,opts)=>{if(url.startsWith('https://private.test')){attempts.push(url);if(attempts.length===1)return {ok:false,status:400};}return orig(url,opts);};
 s.button.click();await settle();
 assert.deepEqual(attempts,['https://private.test/video.mp4?fresh=2','https://private.test/video.mp4?fresh=3']);
 assert.deepEqual(saved,[{url:'blob:https://nene.test/fresh',name:'NENE-AI-'+JOB+'.mp4'}]);
 assert.equal(s.requests.filter(x=>x.url.endsWith('/media-url')).length,3);
 assert.equal(s.button.disabled,false);s.dom.window.close();
});
test('a second expired link is not handed to the picker and no infinite retry is made',async()=>{
 const s=await downloadSetup();const orig=s.w.fetch;let nativeCalls=0,attempts=0;
 s.w.neneSave=()=>{nativeCalls++;return true;};
 s.w.fetch=async(url,opts)=>{if(url.startsWith('https://private.test')){attempts++;return {ok:false,status:400};}return orig(url,opts);};
 s.button.click();await settle();assert.equal(attempts,2);assert.equal(nativeCalls,0);assert.match(s.root.textContent,/No extra credits are charged/);s.dom.window.close();
});
test('switching accounts while video bytes transfer never passes the file to Android',async()=>{
 const s=await downloadSetup();const orig=s.w.fetch;let nativeCalls=0;
 s.w.neneSave=()=>{nativeCalls++;return true;};
 s.w.fetch=async(url,opts)=>{const r=await orig(url,opts);if(url.startsWith('https://private.test'))s.setOwner(null);return r;};
 s.button.click();await settle();assert.equal(nativeCalls,0);s.dom.window.close();
});

test('expired online video displays Gallery guidance without trying playback or download',async()=>{
 const s=await setup();const root=s.w.document.createElement('div');s.w.document.getElementById('screen').replaceChildren(root);const calls=[];s.w.fetch=async url=>{calls.push(url);return {ok:true,status:200,json:async()=>({videos:[{id:JOB,title:'Saved phone film',cloud_expired:true}]})};};
 try{await s.w.neneLoadFinishedVideos(root);await settle();assert.match(root.textContent,/Online recovery ended.*Gallery/);assert.equal(root.querySelector('video'),null);assert.equal(calls.filter(x=>x.includes('/media-url')).length,0);}finally{s.dom.window.close();}
});


async function recoverySetup({directFailure=false,broken=false,switchOwner=false}={}){
 const s=await downloadSetup(),orig=s.w.fetch;let reads=0,created=0,revoked=[],played=[];
 s.w.URL.createObjectURL=blob=>{assert.equal(blob.type,'video/mp4');assert.equal(blob.size,16);created++;return 'blob:https://nene.test/recovery-'+created;};
 s.w.URL.revokeObjectURL=url=>revoked.push(url);
 s.w.HTMLMediaElement.prototype.play=async function(){played.push(this.src);if(this.src.startsWith('https:'))throw new s.w.DOMException('Cannot play','NotSupportedError');};
 s.w.fetch=async(url,options={})=>{
  if(url.endsWith('/media-recovery')){s.requests.push({url,options});reads++;if(switchOwner)s.setOwner(null);return {ok:true,status:200,headers:{get:k=>k==='content-type'?'video/mp4':k==='content-length'?(broken?'40000000':'16'):null},blob:async()=>new s.w.Blob(['0123456789abcdef'],{type:'video/mp4'})};}
  if(directFailure&&url.startsWith('https://private.test')){s.requests.push({url,options});throw new TypeError('Failed to fetch');}
  return orig(url,options);
 };
 return {...s,play:[...s.root.querySelectorAll('button')].find(b=>b.textContent.includes('Play video')),player:s.root.querySelector('video'),played,revoked,counts:()=>({reads,created})};
}
test('saved video playback recovers a blank remote player with one authenticated fallback and local bytes',async()=>{
 const s=await recoverySetup();s.play.click();await settle();
 assert.deepEqual(s.counts(),{reads:1,created:1});assert.deepEqual(s.played,['https://private.test/video.mp4?fresh=2','blob:https://nene.test/recovery-1']);
 const transfer=s.requests.find(r=>r.url.endsWith('/media-recovery'));
 assert.equal(transfer.url,'https://api.test/api/generations/'+JOB+'/media-recovery');assert.equal(transfer.options.credentials,'omit');assert.ok(transfer.options.headers.Authorization.startsWith('Bearer '));assert.equal(transfer.options.redirect,'error');
 assert.ok(s.requests.every(r=>!r.options.method));assert.match(s.root.textContent,/saved video is ready/);
 s.root.remove();await settle();assert.deepEqual(s.revoked,['blob:https://nene.test/recovery-1']);s.dom.window.close();
});
test('preload error does not recover bytes until user requests playback; blank playback triggers bounded retry',async()=>{
 const s=await recoverySetup();let timer=null;
 s.w.HTMLMediaElement.prototype.play=async function(){if(this.src.startsWith('https:'))return new Promise(()=>{});};
 const real=s.w.setTimeout.bind(s.w);s.w.setTimeout=(fn,ms,...args)=>{if(ms===10000){timer=fn;return 9999;}return real(fn,ms,...args);};
 s.player.dispatchEvent(new s.w.Event('error'));await settle();assert.equal(s.counts().reads,0);
 s.play.click();await settle();assert.ok(timer);timer();await settle();assert.equal(s.counts().reads,1);assert.match(s.player.src,/^blob:/);s.dom.window.close();
});
test('playback recovery refuses oversized responses and does not loop',async()=>{
 const s=await recoverySetup({broken:true});s.play.click();await settle();
 assert.deepEqual(s.counts(),{reads:1,created:0});assert.equal(s.play.disabled,false);assert.match(s.root.textContent,/No extra credits are charged/);s.dom.window.close();
});
test('account switch while recovering playback never displays the other owner’s bytes',async()=>{
 const s=await recoverySetup({switchOwner:true});s.play.click();await settle();
 assert.equal(s.counts().created,0);assert.equal(s.player.getAttribute('src'),null);s.dom.window.close();
});
test('blocked automatic playback prompts the user instead of downloading again',async()=>{
 const s=await recoverySetup();s.w.HTMLMediaElement.prototype.play=async()=>{throw new s.w.DOMException('Tap to play','NotAllowedError');};
 s.play.click();await settle();assert.equal(s.counts().reads,0);assert.match(s.root.textContent,/Tap the play control/);s.dom.window.close();
});
test('failed direct storage download recovers via authenticated API and native save without any paid request',async()=>{
 const s=await recoverySetup({directFailure:true});let saved=[];
 s.w.neneSave=(url,name)=>{saved.push({url,name});return true;};
 s.button.click();await settle();
 assert.deepEqual(s.counts(),{reads:1,created:1});assert.deepEqual(saved,[{url:'blob:https://nene.test/recovery-1',name:'NENE-AI-'+JOB+'.mp4'}]);
 assert.ok(s.requests.every(r=>!r.options.method));assert.equal(s.button.disabled,false);s.dom.window.close();
});
test('download after successful recovery uses the already validated local clip',async()=>{
 const s=await recoverySetup({directFailure:true});let saved=[];
 s.w.neneSave=(url,name)=>{saved.push({url,name});return true;};s.play.click();await settle();s.button.click();await settle();
 assert.deepEqual(s.counts(),{reads:1,created:2});assert.equal(saved.length,1);assert.ok(s.requests.every(r=>!r.options.method));s.dom.window.close();
});

test('Text to Video helper control changes no longer block credit review; submission stays explicit',async()=>{
 const s=await setup({standardOnly:true,backup:true,primary:false}),d=s.w.document;
 const modal=d.createElement('div');modal.id='modalbox';d.body.append(modal);
 s.w.showModal=()=>{};s.w.closeModal=()=>modal.replaceChildren();
 s.w.eval(fs.readFileSync(path.join(__dirname,'../prompt-assist.js'),'utf8'));
 const field=d.getElementById('prompt');field.value='A blue bird on a tree.';
 s.w.enhanceNenePrompt();[...modal.querySelectorAll('button')].find(b=>b.textContent==='Use this prompt').click();
 d.getElementById('choice-lighting').click();[...d.querySelectorAll('[role=radio]')].find(b=>b.textContent==='Golden-hour lighting').click();
 d.getElementById('video-sound').value='Soft wind';
 d.getElementById('video-review').click();await settle();
 assert.equal(d.getElementById('video-generate').disabled,false);
 assert.match(field.value,/A blue bird on a tree/);assert.match(field.value,/Lighting: Golden-hour lighting/);
 assert.doesNotMatch(field.value,/Lighting: Natural cinematic lighting/);assert.equal(submissions(s).length,0);
 assert.match(d.getElementById('video-generate').textContent,/120 paid credits/);
 d.getElementById('choice-style').click();[...d.querySelectorAll('[role=radio]')].find(b=>b.textContent==='Animated').click();
 assert.equal(d.getElementById('video-generate').disabled,true);assert.equal(submissions(s).length,0);
 d.getElementById('video-review').click();await settle();d.getElementById('video-generate').click();await settle();
 assert.equal(submissions(s).length,1);const body=JSON.parse(submissions(s)[0].options.body);
 assert.equal(body.type,'text-to-video');assert.equal(body.credit_limit,'120');assert.equal(body.resolution,'480p');
 assert.match(body.prompt,/Visual style: Animated/);assert.match(body.prompt,/Lighting: Golden-hour lighting/);assert.match(body.prompt,/Sound direction: Soft wind/);
 s.dom.window.close();
});
