/* Owner-scoped Story jobs. Replays use the original paid request and key. */
(() => {
  'use strict';
  const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const node=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
  const finishedMessage='Done. Check in My Creations for the finished video.';
  const running=new Set();
  function isRunning(state){
    return Array.from(running).some(other=>other===state || (state.storyId && other.storyId===state.storyId) || (state.localId && other.localId===state.localId));
  }
  function key(owner){return 'nene_durable_story_v1:'+owner;}
  function savedFor(owner,id){
    const current=JSON.parse(localStorage.getItem(key(owner))||'null');
    if(current?.storyId===id)return current;
    return JSON.parse(localStorage.getItem(key(owner)+':'+id)||'null');
  }
  function save(state,select=false){
    const ownerKey=key(state.owner);
    const previous=JSON.parse(localStorage.getItem(ownerKey)||'null');
    state.localId ||= state.storyId || crypto.randomUUID();
    const same=previous && (previous.localId===state.localId || (state.storyId && previous.storyId===state.storyId));
    if(select && previous && !same && !previous.completed){
      previous.localId ||= previous.storyId || crypto.randomUUID();
      localStorage.setItem(ownerKey+':'+(previous.storyId||previous.localId),JSON.stringify(previous));
    }
    const data=JSON.stringify(state,(k,v)=>k==='reference'?undefined:v);
    localStorage.setItem(ownerKey+':'+(state.storyId||state.localId),data);
    if(select||same||!previous)localStorage.setItem(ownerKey,data);
    const resume=document.getElementById('neneResumeStory');
    if(resume&&onStoryPage(state))resume.hidden=!!state.completed;
  }
  async function api(owner,path,options={}){
    const token=await window.neneAuthGetAccessToken?.();
    if(!token||owner!==await window.neneAuthGetUserId?.())throw Error('Sign in to the same account to continue this story.');
    let subject;try{subject=JSON.parse(atob(token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/'))).sub;}catch(_){}
    if(subject!==owner)throw Error('Check your account before continuing.');
    const base=new URL(window.NENE_DIRECTOR_CONFIG?.backendUrl||'');
    if(base.protocol!=='https:')throw Error('Story creation is temporarily unavailable.');
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),path==='/api/image-upload'?120000:30000);
    try{
      const response=await fetch(base.href.replace(/\/$/,'')+path,{...options,cache:'no-store',signal:controller.signal,headers:{Authorization:'Bearer '+token,...options.headers}});
      const data=await response.json().catch(()=>({}));
      if(owner!==await window.neneAuthGetUserId?.())throw Error('Account changed. Reopen Story Studio.');
      if(!response.ok){const raw=typeof data.detail==='string'?data.detail:'';throw Error(/provider|database|worker|durable|LTX|configuration/i.test(raw)?'Story creation is temporarily unavailable.':raw||'Story request failed. Try continuing the saved story.');}
      return data;
    }catch(e){if(e.name==='AbortError')throw Error(path==='/api/image-upload'?'The private character image upload took too long. No new scene was submitted during this upload.':'The story request timed out.');throw e;}
    finally{clearTimeout(timer);}
  }
  const send=(owner,path,body,method='POST',idempotency)=>api(owner,path,{method,headers:{'Content-Type':'application/json',...(idempotency?{'Idempotency-Key':idempotency}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{})});
  function message(text,phase){let box=document.getElementById('neneStoryProgress');if(!box){box=node('div');box.id='neneStoryProgress';box.className='notice';box.setAttribute('role','status');document.querySelector('main')?.append(box);}
    if(phase&&window.neneCreationStatus)window.neneCreationStatus(box,text,phase);
    else box.textContent=text;
  }
  const storyPages=new WeakMap();
  function onStoryPage(state){
    if(!storyPages.has(state))storyPages.set(state,document.querySelector('main'));
    return !!storyPages.get(state)?.isConnected;
  }
  function progress(state,label,text){
    if(!onStoryPage(state))return;
    const phase={'Creating…':'story','Combining…':'combining','Done':'done'}[label];
    message(text,document.getElementById('storyScenes')?phase:null);
    const box=document.getElementById('neneStoryProgress');box.dataset.state=label;box.setAttribute('aria-live','polite');
    const button=document.getElementById('neneGenerateStoryScenesBtn');
    if(button){button.textContent=label;button.disabled=['Creating…','Combining…','Done'].includes(label);}
  }
  const statusLabel=status=>status==='succeeded'||status==='completed'?'Done':status==='failed'?'Failed':status==='queued'?'Queued':['pending','planned','draft'].includes(status)?'Not started':'Creating…';
  function prepare(plan,profile,filmFormat){
    const duration=Number(document.getElementById('neneDuration')?.value),resolution=document.getElementById('neneResolution')?.value;
    if(!(profile.durations||[6,8,10]).includes(duration)||!(profile.resolutions||['720p','1080p']).includes(resolution))throw Error('Choose a supported scene length and quality.');
    return plan.scenes.map((scene,i)=>{
      const chars=scene.characters||[];
      const sound=String(scene.sound_direction||'').trim();
      if(sound.length>500)throw Error('Limit each sound direction to 500 characters.');
      const prompt=[`Scene ${i+1} of ${plan.scenes.length}: ${scene.title}. ${scene.brief}`,
        'Overall story: '+plan.storyPrompt,plan.characterDirection||'',
        'Visual style: '+(plan.genre||'Cinematic'),
        ...chars.map(c=>`Character guidance: ${c.name}. Appearance: ${c.appearance||''}. Wardrobe: ${c.wardrobe||''}. Personality: ${c.personality||''}. Preserve visual continuity.`),
        scene.generate_audio!==false&&sound?'Sound direction: '+sound:''].filter(Boolean).join('\n');
      if(prompt.length>5000)throw Error('Shorten your story and character descriptions to fit the scene prompt limit.');
      return {scene_index:i,prompt,duration_seconds:duration,generate_audio:scene.generate_audio!==false,sound_direction:sound,
        body:{type:chars.length===1&&chars[0].referenceImage?'image-to-video':'text-to-video',provider:profile.provider,model:profile.model,resolution,duration,aspect_ratio:chars.length===1&&chars[0].referenceImage?profile.reference_aspect_ratio:filmFormat,prompt,generate_audio:scene.generate_audio!==false},referenceCharacterId:chars.length===1?chars[0].id:null,reference:chars.length===1?chars[0].referenceImage:null};
    });
  }
  function review(state,quote,onConfirm,selectable=false){
    document.getElementById('neneStoryReview')?.remove();
    const dialog=node('dialog');dialog.id='neneStoryReview';dialog.style.cssText='background:#15120c;color:#f7edda;border:1px solid #967735;border-radius:18px;padding:22px;max-width:90vw';
    const summary=node('p');dialog.append(node('h2','Review story credits'),summary);
    const checks=[];
    quote.scenes.forEach((scene,i)=>{const row=node('label');row.style.display='block';
      const check=node('input');check.type='checkbox';check.checked=true;check.dataset.scene=state.scenes[i].scene_index;check.setAttribute('aria-label','Generate scene '+(state.scenes[i].scene_index+1));checks.push(check);
      if(selectable)row.append(check);
      row.append(document.createTextNode(`Scene ${state.scenes[i].scene_index+1}: ${scene.credits} paid credits`));dialog.append(row);
    });
    if(state.autoAssemble){
      const seconds=state.scenes.reduce((n,scene)=>n+scene.duration_seconds,0);
      dialog.append(node('p',seconds/60+'-minute film · '+state.scenes.length+' × 30-second clips. All selected clips are joined automatically into one 480p film when finished. You can close the app while processing.'));
    }
    dialog.append(node('p',selectable?'Select scenes to generate now. Unselected scenes stay saved in your account for later. Remaining prices are estimates and will be reviewed again.':'Scene sound and combining the film are included. Editing preview is free; an edited export has its own price confirmation. Failed scene reservations are released before a paid replacement.'));
    const cancel=node('button','Back');cancel.className='btn';cancel.onclick=()=>dialog.close();
    const confirm=node('button');confirm.className='btn gold';
    const selected=()=>checks.flatMap((c,i)=>c.checked?[i]:[]);
    const update=()=>{const indices=selected(),total=indices.reduce((v,i)=>v+Number(quote.scenes[i].credits),0),remaining=Number(quote.total_credits)-total;
      summary.textContent=`${indices.length} scenes · ${total} paid credits total.`+(selectable?` Remaining scenes: ${remaining} credits estimated.`:'');
      confirm.textContent=`Generate ${selectable?'selected scenes':'story'} · ${total} paid credits`;confirm.disabled=!indices.length;
    };
    checks.forEach(c=>c.onchange=update);update();
    confirm.onclick=()=>{const indices=selected();if(!indices.length)return;confirm.disabled=true;dialog.close();onConfirm(indices.map(i=>state.scenes[i].scene_index));};
    dialog.append(cancel,confirm);document.body.append(dialog);dialog.addEventListener('close',()=>dialog.remove(),{once:true});dialog.showModal();
  }
  async function storyQuote(owner,scenes){
    const quote=await send(owner,'/api/stories/quote',{scenes:scenes.map(s=>{const b=s.body;return {provider:b.provider,model:b.model,resolution:b.resolution,duration:b.duration};})});
    if(!Array.isArray(quote.scenes)||quote.scenes.length!==scenes.length||!Number.isFinite(Number(quote.total_credits))||Number(quote.total_credits)<=0||quote.scenes.some((s,i)=>s.scene_index!==i||!Number.isFinite(Number(s.credits))||Number(s.credits)<=0))throw Error('A valid total story quote is not available. Nothing was submitted.');
    return quote;
  }
  function action(label,fn){const b=node('button',label);b.type='button';b.className='btn';b.onclick=async()=>{b.disabled=true;try{await fn();}catch(e){message(e.message);}finally{b.disabled=false;}};return b;}
  async function secureMedia(owner,path){const data=await api(owner,path),url=new URL(data.url||data.video_url);if(url.protocol!=='https:')throw Error('A secure playback link is unavailable.');return url.href;}
  async function watchFilm(state){
    const dialog=node('dialog');
    dialog.id='neneFilmPlayer';
    dialog.setAttribute('aria-label','Finished film');
    dialog.style.cssText='position:fixed;inset:0;margin:0;padding:0;border:0;width:100%;height:100%;max-width:none;max-height:none;background:black;color:white';
    const video=node('video');
    video.controls=true;
    video.playsInline=true;
    video.style.cssText='display:block;width:100%;height:100%;object-fit:contain;background:black';
    const close=node('button','Close');
    close.className='btn';
    close.style.cssText='position:absolute;top:max(12px,env(safe-area-inset-top));right:max(12px,env(safe-area-inset-right));width:auto';
    close.onclick=()=>dialog.close();
    dialog.onclose=()=>{video.pause();video.removeAttribute('src');video.load();dialog.remove();};
    dialog.append(video,close);
    document.body.append(dialog);
    dialog.showModal();
    // Request native fullscreen during the tap. The dialog also fills the viewport.
    try{video.requestFullscreen?.().catch(()=>{});}catch(_){}
    try{
      const url=await secureMedia(state.owner,`/api/stories/${state.storyId}/video`);
      if(!dialog.open)return;
      video.src=url;
      try{await video.play();}catch(_){/* Native controls allow tap to play. */}
    }catch(error){if(dialog.open)dialog.close();throw error;}
  }
  async function workspace(state){
    onStoryPage(state);
    const story=await api(state.owner,`/api/stories/${state.storyId}`);
    if(!Array.isArray(story.scenes))return;
    if(!state.scenes.length&&story.scenes.every(s=>s.generation_request||story.character_lock?.scene_settings?.[String(s.scene_index)])){
      state.batchMode=!!story.character_lock?.scene_settings;
      state.scenes=story.scenes.map(s=>({...s,body:s.generation_request||{...story.character_lock.scene_settings[String(s.scene_index)],prompt:s.prompt,duration:s.duration_seconds,generate_audio:s.generate_audio},generationId:s.generation_id,linked:!!s.generation_id}));state.scenesSaved=true;state.title=story.title;state.prompt=story.prompt;
    }
    if(!onStoryPage(state))return story;
    if(story.status==='completed'&&!document.getElementById('neneStoryFilms')){
      document.getElementById('neneStoryWorkspace')?.remove();
      return story;
    }
    let box=document.getElementById('neneStoryWorkspace');if(!box){box=node('section');box.id='neneStoryWorkspace';document.querySelector('main')?.append(box);}
    box.dataset.storyId=state.storyId;
    box.replaceChildren(node('h2',story.title||state.title||'Your story'));
    const inCreations=!!document.getElementById('neneStoryFilms');
    const player=node('video');player.controls=true;player.playsInline=true;player.style.cssText='width:100%;border-radius:14px';if(inCreations)box.append(player);
    const scenes=[...story.scenes].sort((a,b)=>a.scene_index-b.scene_index);
    let current=-1;
    async function playScene(index,autoplay=true){if(state.owner!==await window.neneAuthGetUserId?.()||!box.isConnected)return;const scene=scenes[index];if(!scene||scene.status!=='succeeded')return;const url=await secureMedia(state.owner,`/api/generations/${scene.generation_id}/media-url`);if(!box.isConnected)return;current=index;player.src=url;player.setAttribute('aria-label',`Scene ${index+1}`);if(autoplay)try{await player.play();}catch(_){message('Tap play on the video to continue.');}}
    player.onended=()=>{if(scenes[current+1]?.status==='succeeded')void playScene(current+1).catch(e=>message(e.message));};
    if(inCreations)box.append(action('Preview scenes in order',()=>playScene(0)));
    for(const scene of scenes){
      const row=node('div');row.append(node('p',`Scene ${scene.scene_index+1} · ${statusLabel(scene.status)}`));
      if(inCreations&&scene.status==='succeeded')row.append(action('Preview scene '+(scene.scene_index+1),()=>playScene(scene.scene_index)));
      if(scene.status==='failed')row.append(action('Review retry for scene '+(scene.scene_index+1),async()=>{
        if(isRunning(state))return;
        const local=state.scenes?.find(s=>s.scene_index===scene.scene_index);
        if(!local?.body)throw Error('Open this story on its original device to review the exact failed scene settings.');
        const quote=await storyQuote(state.owner,[local]);
        const retryState={...state,scenes:[local]};
        review(retryState,quote,async()=>{if(isRunning(state))return;running.add(state);try{
          const result=await send(state.owner,`/api/stories/${state.storyId}/scenes/${scene.scene_index}/retry`,{failed_generation_id:scene.generation_id,credit_limit:String(quote.scenes[0].credits)});
          if(!UUID.test(result.generation_id))throw Error('Retry could not be confirmed. Check saved progress.');
          local.generationId=result.generation_id;local.linked=true;local.requestKey='story-retry:'+scene.generation_id;save(state);
          message('Failed reservation released. Checking the same replacement job safely.');
        }catch(e){message(e.message+' Use Continue saved story to recover the same retry safely.');return;}finally{running.delete(state);}await run(state);});
      }));
      box.append(row);
    }
    if(state.batchMode&&scenes.some(s=>!s.generation_id))box.append(action('Choose remaining scenes',()=>continueStory(state)));
    if(story.status!=='completed'&&scenes.length&&scenes.every(s=>s.status==='succeeded'))box.append(action('Combine into film',()=>assemble(state)));
    if(story.status==='completed'&&story.cloud_expired!==true){
      if(inCreations){box.prepend(node('p','Your film is ready and saved to My Creations.'),action('Watch finished film',()=>{player.pause();return watchFilm(state);}));
        if(window.NENENormalDownload)box.append(window.NENENormalDownload.button({owner:state.owner,id:state.storyId,kind:'story',getUrl:()=>secureMedia(state.owner,'/api/stories/'+state.storyId+'/video')}));}
      box.append(action('Report AI content',()=>window.neneOpenOutputReport?.({kind:'story',id:state.storyId,owner:state.owner})),
        action('Edit finished film',async()=>{
          const url=await secureMedia(state.owner,`/api/stories/${state.storyId}/video`);
          const response=await fetch(url);if(!response.ok)throw Error('Film download failed. Retry without generating again.');
          const blob=await response.blob();if(!blob.size||blob.size>160*1024*1024)throw Error('Film exceeds the editor import limit.');
          if(state.owner!==await window.neneAuthGetUserId?.())throw Error('Account changed.');
          await window.neneOpenVideoEditor?.({owner:state.owner,importFiles:[new File([blob],'story-film.mp4',{type:'video/mp4'})],format:story.character_lock?.film_aspect_ratio==='9:16'?'9:16':'16:9'});
        }));
      if(inCreations)box.append(action('Saved to My Creations · Open',()=>window.renderCreations?.()));
    }
    if(story.cloud_expired===true)box.append(node('p','Online recovery ended. Find your downloaded film in Gallery.','subtitle'));
    return story;
  }
  function creationsButton(){return action('Go to My Creations',()=>window.renderCreations('stories'));}
  function showReady(state){
    if(!onStoryPage(state))return;
    document.getElementById('neneResumeStory')?.setAttribute('hidden','');
    progress(state,'Done',finishedMessage);
    const box=document.getElementById('neneStoryProgress');
    if(document.getElementById('storyScenes')&&window.neneCreationReady)window.neneCreationReady(box,finishedMessage,'stories',state.owner);
    else if(!document.getElementById('neneStoryFilms'))box.append(creationsButton());
  }
  async function assemble(state){
    if(state.owner!==await window.neneAuthGetUserId?.())throw Error('Sign in to the same account.');
    progress(state,'Combining…','Combining your story with its scene sound…');
    await send(state.owner,`/api/stories/${state.storyId}/assemble`,undefined,'POST',`story:${state.storyId}:assembly:v1`);
    await poll(state,`/api/stories/${state.storyId}/assembly`,d=>d.assembly,d=>d?.status==='succeeded');
    state.completed=true;save(state);
    await workspace(state);
    showReady(state);
  }
  async function poll(state,path,extract,done,onStatus){
    for(let i=0;i<130;i++){
      const data=extract(await api(state.owner,path));
      if(onStatus)onStatus(data);
      if(done(data))return data;
      if(['failed','cancelled','canceled','rejected'].includes(data?.status))throw Error('A story job stopped. Your saved story remains available; no replacement job was submitted.');
      await new Promise(resolve=>setTimeout(resolve,7000));
    }
    throw Error('Your story is still processing. Continue the saved story later to check it.');
  }
  async function run(state,selectedIndices){
    if(isRunning(state))return;running.add(state);
    progress(state,'Creating…','Creating… checking your saved story progress.');
    try{
      // Saving before any paid request is mandatory. If storage fails, stop.
      if(state.storyId){const stored=await api(state.owner,`/api/stories/${state.storyId}`);for(const scene of state.scenes){const remote=stored.scenes?.find(s=>s.scene_index===scene.scene_index);if(remote?.generation_id){scene.generationId=remote.generation_id;scene.linked=true;}}}
      save(state,true);
      // Confirm every private reference before the first paid scene request.
      // Long films reuse an already-uploaded owned character reference instead
      // of uploading the same image repeatedly for all ten clips.
      const referenceCache=new Map(state.autoAssemble?state.scenes.filter(s=>s.referenceCharacterId&&s.body.source_image_id).map(s=>[s.referenceCharacterId,s.body.source_image_id]):[]);
      for(const scene of state.scenes){
        if(scene.body.type!=='image-to-video'||scene.body.source_image_id)continue;
        if(state.autoAssemble&&scene.referenceCharacterId&&referenceCache.has(scene.referenceCharacterId)){
          scene.body.source_image_id=referenceCache.get(scene.referenceCharacterId);save(state);continue;
        }
        if(!scene.reference&&UUID.test(scene.referenceCharacterId)){
          const character=await api(state.owner,`/api/characters/${scene.referenceCharacterId}`);
          scene.reference=character.profile?.referenceImage;
        }
        if(!scene.reference)throw Error('The saved character reference is unavailable. No new scene was submitted.');
        const uploaded=await send(state.owner,'/api/image-upload',{data_uri:scene.reference});
        if(uploaded.private!==true||!UUID.test(uploaded.source_image_id))throw Error('A private character reference could not be confirmed.');
        scene.body.source_image_id=uploaded.source_image_id;if(state.autoAssemble&&scene.referenceCharacterId)referenceCache.set(scene.referenceCharacterId,uploaded.source_image_id);save(state);
      }
      if(!state.storyId){
        const created=await send(state.owner,'/api/stories',{title:state.title,prompt:state.prompt,character_lock:{film_aspect_ratio:state.filmFormat||'16:9',character_ids:state.characterIds,...(state.autoAssemble?{auto_assemble:true}:{}),...(state.batchMode?{scene_settings:Object.fromEntries(state.scenes.map(s=>[String(s.scene_index),Object.fromEntries(['type','provider','model','resolution','aspect_ratio','source_image_id'].filter(k=>s.body[k]!==undefined).map(k=>[k,s.body[k]]))]))}:{})}});
        if(!UUID.test(created.id))throw Error('The saved story could not be confirmed.');
        state.storyId=created.id;save(state);localStorage.removeItem(key(state.owner)+':'+state.localId);
      }
      if(!state.scenesSaved){
        await send(state.owner,`/api/stories/${state.storyId}/scenes`,{scenes:state.scenes.map(({scene_index,prompt,duration_seconds,generate_audio,sound_direction})=>({scene_index,prompt,duration_seconds,generate_audio,sound_direction}))},'PUT');
        state.scenesSaved=true;save(state);
      }
      if(state.batchMode&&selectedIndices?.length){
        const batch=await send(state.owner,`/api/stories/${state.storyId}/generate-selected`,{scenes:state.scenes.filter(s=>selectedIndices.includes(s.scene_index)).map(s=>({scene_index:s.scene_index,credit_limit:s.body.credit_limit}))});
        if(!Array.isArray(batch.scenes)||batch.scenes.length!==selectedIndices.length||new Set(batch.scenes.map(s=>s.scene_index)).size!==selectedIndices.length||batch.scenes.some(s=>!selectedIndices.includes(s.scene_index)))throw Error('The batch response could not be confirmed. Check saved progress before continuing.');
        for(const result of batch.scenes){const scene=state.scenes.find(s=>s.scene_index===result.scene_index);if(!scene||!UUID.test(result.generation_id))throw Error('Check saved batch progress before continuing.');scene.generationId=result.generation_id;scene.linked=true;}save(state);
      }
      for(const scene of state.scenes){
        if(state.batchMode&&!scene.generationId)continue;
        progress(state,'Creating…',`Creating… scene ${scene.scene_index+1} of ${state.scenes.length}. Checking saved progress…`);
        if(!scene.generationId){
          scene.requestKey=scene.requestKey||crypto.randomUUID();save(state);
          const accepted=await send(state.owner,'/api/generations',scene.body,'POST',scene.requestKey);
          if(!UUID.test(accepted.generation_id))throw Error('The scene submission could not be confirmed. Continue this saved story safely.');
          scene.generationId=accepted.generation_id;save(state);
        }
        if(!scene.linked){await send(state.owner,`/api/stories/${state.storyId}/scenes/${scene.scene_index}/generation`,{generation_id:scene.generationId});scene.linked=true;save(state);}
        await poll(state,`/api/generations/${scene.generationId}`,d=>d.generation||d,d=>d?.status==='succeeded',d=>progress(state,'Creating…',`Creating… scene ${scene.scene_index+1} of ${state.scenes.length} · ${statusLabel(d?.status)}`));
      }
      const remoteStory=await workspace(state);
      if(remoteStory?.status==='completed'){state.completed=true;save(state);showReady(state);}
      else if(state.scenes.every(s=>s.generationId))await assemble(state);
      else progress(state,'Paused','Selected scenes are done. Remaining scenes are saved to your account. Buy credits, then choose remaining scenes to continue.');
      try{await window.neneRefreshPaidWallet?.();}catch(_){}
    }catch(e){progress(state,'Check saved progress',e.message+' Continue saved story checks the same jobs; use Review retry only for confirmed failed scenes.');if(state.storyId)try{await workspace(state);}catch(_){} }
    finally{running.delete(state);}
  }
  async function continueStory(state){
    if(isRunning(state))return;
    const story=state.storyId?await workspace(state):null;
    if(story?.status==='completed'){state.completed=true;save(state);showReady(state);return;}
    if(!state.batchMode||!story){await run(state);return;}
    for(const scene of state.scenes){const remote=story.scenes?.find(s=>s.scene_index===scene.scene_index);if(remote?.generation_id){scene.generationId=remote.generation_id;scene.linked=true;}}
    const pending=state.scenes.filter(s=>!s.generationId);
    if(!pending.length){await run(state,[]);return;}
    const quote=await storyQuote(state.owner,pending);
    quote.scenes.forEach((q,i)=>pending[i].body.credit_limit=String(q.credits));
    review({...state,scenes:pending},quote,indices=>run(state,indices),true);
  }
  window.neneGenerateDurableStory=async plan=>{
    try{
      const owner=await window.neneAuthGetUserId?.();
      if(!owner||plan?.owner!==owner)throw Error('Sign in and build a story plan in this account first.');
      const page=document.querySelector('main');
      if(Array.from(running).some(story=>storyPages.get(story)===page))return;
      const state={batchMode:false,owner,title:plan.title.slice(0,160),prompt:plan.storyPrompt,characterIds:plan.characters.map(c=>c.id),scenes:[]};
      const available=await api(owner,'/api/generation-availability');
      if(!available.accepting_requests||!available.generate_audio_supported||!available.story_audio_supported)throw Error('Story creation is temporarily unavailable. Nothing was submitted and no credits were charged.');
      state.batchMode=available.story_selected_scenes_supported===true;
      const profile=available.story_generation;
      if(!profile||!['ltx','magic-hour'].includes(profile.provider)||!profile.model)throw Error('Story creation is temporarily unavailable. No credits were charged.');
      state.filmFormat=document.getElementById('storyFormat')?.value==='9:16'?'9:16':'16:9';
      state.scenes=prepare(plan,profile,state.filmFormat);
      state.autoAssemble=state.batchMode&&profile.provider==='magic-hour'&&[2,4,10].includes(state.scenes.length)&&state.scenes.every(s=>s.duration_seconds===30&&s.body.resolution==='480p');
      const quote=await storyQuote(owner,state.scenes);
      quote.scenes.forEach((q,i)=>state.scenes[i].body.credit_limit=String(q.credits));
      review(state,quote,indices=>run(state,indices),state.batchMode);
    }catch(e){message(e.message);}
  };
  window.addEventListener('nene-auth-changed',()=>{document.getElementById('neneFilmPlayer')?.close();document.getElementById('neneStoryReview')?.remove();document.getElementById('neneStoryProgress')?.remove();document.getElementById('neneStoryWorkspace')?.remove();document.getElementById('neneStoryFilms')?.replaceChildren();document.querySelectorAll('video[data-story-result]').forEach(n=>n.remove());});
  const libraryLoads=new WeakMap();
  window.neneLoadStoryLibrary=async root=>{
    if(!root)return;
    const token={};
    libraryLoads.set(root,token);
    const owner=await window.neneAuthGetUserId?.();
    const active=()=>root.isConnected&&libraryLoads.get(root)===token;
    const rows=new Map();
    root.textContent='Loading your story films…';
    async function refresh(){
      if(!active()||owner!==await window.neneAuthGetUserId?.())return;
      let pending=false;
      try{
        if(!owner)throw Error('Sign in to see your stories.');
        const data=await api(owner,'/api/stories');
        if(!active())return;
        if(!rows.size)root.replaceChildren();
        for(const story of data.items||[]){
          if(!UUID.test(story.id))continue;
          pending ||= ['generating','assembling','queued','running','processing'].includes(story.status);
          if(rows.get(story.id)?.status===story.status&&rows.get(story.id)?.cloud_expired===story.cloud_expired)continue;
          const row=rows.get(story.id)?.row||node('article');
          const state={owner,storyId:story.id,title:story.title,scenes:[]};
          row.className='block';
          row.replaceChildren(node('h3',story.title),node('p',statusLabel(story.status)));
          if(story.cloud_expired===true){row.append(node('p','Online recovery ended. Find your downloaded film in Gallery.','subtitle'));}
          else if(story.status==='completed'){
            row.append(action('Watch finished film',()=>watchFilm(state)));
            if(window.NENENormalDownload)row.append(window.NENENormalDownload.button({owner,id:story.id,kind:'story',getUrl:()=>secureMedia(owner,'/api/stories/'+story.id+'/video')}));
            const saved=savedFor(owner,story.id);
            if(document.getElementById('neneStoryWorkspace')?.dataset.storyId===story.id&&rows.get(story.id)?.status!=='completed')await workspace(saved?.storyId===story.id?saved:state);
          }
          row.append(action('Open story',async()=>{
            const saved=savedFor(owner,story.id);
            await workspace(saved?.storyId===story.id?saved:state);
          }));
          if(!isRunning(state)&&story.status!=='assembling')row.append(action('Delete story',async()=>{
            if(!window.confirm('Delete “'+story.title+'” from My Creations?'))return;
            await api(owner,'/api/stories/'+story.id,{method:'DELETE'});
            const current=JSON.parse(localStorage.getItem(key(owner))||'null');
            if(current?.storyId===story.id)localStorage.removeItem(key(owner));
            localStorage.removeItem(key(owner)+':'+story.id);
            if(document.getElementById('neneStoryWorkspace')?.dataset.storyId===story.id)document.getElementById('neneStoryWorkspace').remove();
            await window.neneLoadStoryLibrary(root);
          }));
          if(!row.parentNode)root.append(row);
          rows.set(story.id,{row,status:story.status,cloud_expired:story.cloud_expired});
        }
        for(const name of Object.keys(localStorage)){
          if(!name.startsWith(key(owner)+':'))continue;
          const draft=JSON.parse(localStorage.getItem(name));
          if(draft?.owner!==owner||draft.storyId||!draft.localId||rows.has(draft.localId))continue;
          const row=node('article');row.className='block';
          row.append(node('h3',draft.title),action('Continue saved draft',async()=>{const quote=await storyQuote(owner,draft.scenes);quote.scenes.forEach((q,i)=>draft.scenes[i].body.credit_limit=String(q.credits));review(draft,quote,indices=>run(draft,indices),draft.batchMode);}),
            action('Delete draft',async()=>{if(window.confirm('Delete this saved draft?')){localStorage.removeItem(name);const current=JSON.parse(localStorage.getItem(key(owner))||'null');if(current?.localId===draft.localId)localStorage.removeItem(key(owner));await window.neneLoadStoryLibrary(root);}}));
          root.append(row);rows.set(draft.localId,{row});
        }
        if(!root.children.length)root.textContent='No saved story films yet.';
      }catch(e){
        if(active()&&!rows.size)root.textContent=e.message+(owner?' Tap Refresh to check your saved stories again.':'');
        pending=!!owner;
      }
      if(pending&&active())setTimeout(refresh,10000);
    }
    await refresh();
  };
  function installFilmLengthPreset(duration){
    const main=duration.closest('main'),count=main?.querySelector('#storyScenes');
    if(!main||!count||main.querySelector('#neneFilmLength'))return;
    const wrapper=node('div');wrapper.className='block';
    const label=node('label','Finished film length');label.className='label';label.htmlFor='neneFilmLength';
    const preset=node('select');preset.id='neneFilmLength';
    for(const [value,title] of [['custom','Custom scene settings'],['60','1 minute · 2 clips'],['120','2 minutes · 4 clips'],['300','5 minutes · 10 clips']]){
      const option=node('option',title);option.value=value;preset.append(option);
    }
    const hint=node('small','Long films are made from 30-second clips and combined automatically. Review the full credit cost before creating.');hint.className='subtitle';
    wrapper.append(label,preset,hint);
    (count.closest('.block')||count).before(wrapper);
    const sync=()=>{
      const total=Number(count.value)*Number(duration.value);
      preset.value=Number(duration.value)===30&&[60,120,300].includes(total)?String(total):'custom';
    };
    count.addEventListener('change',sync);duration.addEventListener('change',sync);
    preset.addEventListener('change',()=>{
      if(preset.value==='custom')return;
      const number=Number(preset.value)/30;
      if(![2,4,10].includes(number)||![...duration.options].some(o=>o.value==='30'))return;
      if(![...count.options].some(o=>o.value===String(number)))count.append(new Option(number+' scenes',String(number)));
      // Set both values before rendering so the scene editor sees the selected length.
      duration.value='30';count.value=String(number);
      count.dispatchEvent(new Event('change',{bubbles:true}));duration.dispatchEvent(new Event('change',{bubbles:true}));
      sync();
    });
    sync();
  }
  const original=window.openTool;
  window.openTool=async function(type,...args){
    const result=await original.call(this,type,...args);
    if(type!=='story'||!document.getElementById('storyScenes'))return result;
    const lengthInput=document.getElementById('neneDuration'),previousLength=lengthInput.value;
    lengthInput.innerHTML='<option value="6">6 seconds per scene</option><option value="8">8 seconds per scene</option><option value="10">10 seconds per scene</option>';
    lengthInput.disabled=true;
    const quality=document.getElementById('neneResolution');
    quality.replaceChildren();
    document.getElementById('neneProvider')?.closest('.block')?.remove();
    const notice=document.getElementById('neneProviderNotice');if(notice)notice.textContent='Choose sound for each scene. Review the total paid credit cost before generating. Your finished film uses the selected format.';
    const resume=node('button','Continue saved story');resume.className='btn';resume.type='button';resume.onclick=async()=>{try{const owner=await window.neneAuthGetUserId?.();const state=JSON.parse(localStorage.getItem(key(owner))||'null');if(!owner||!state||state.owner!==owner)throw Error('No saved story is waiting in this account on this device.');await continueStory(state);}catch(e){message(e.message);}};
    resume.id='neneResumeStory';document.querySelector('main')?.append(resume);
    window.neneAddCreationHelp?.(quality.closest('main'),'story');
    quality.disabled=true;
    try{const owner=await window.neneAuthGetUserId?.();const saved=JSON.parse(localStorage.getItem(key(owner))||'null');resume.hidden=!saved||saved.completed;
      let savedDraft=null;
      try{savedDraft=JSON.parse(sessionStorage.getItem('nene_story_draft:'+owner)||'null');}catch(_){}
      const availability=await api(owner,'/api/generation-availability');
      const duration=lengthInput;
      if(duration?.isConnected){
        const lengths=(availability.story_generation?.durations||[6,8,10]).filter(n=>[6,8,10,20,30].includes(n));
        const previous=savedDraft?.duration||previousLength||duration.value;
        duration.replaceChildren(...lengths.map(n=>new Option(n+' seconds per scene',String(n))));
        if(lengths.includes(Number(previous)))duration.value=previous;
        duration.disabled=false;
      }
      for(const r of availability.story_generation?.resolutions||['720p','1080p']){if(!['480p','720p','1080p'].includes(r) || (window.NENE_STANDARD_VIDEO_ONLY && r !== '480p'))continue;const option=node('option',r==='480p'?'480p — Standard':r==='720p'?'720p — HD':'1080p — Full HD');option.value=r;quality.append(option);}
      quality.disabled=!quality.options.length;
      if(!quality.disabled&&availability.story_selected_scenes_supported===true&&availability.story_generation?.provider==='magic-hour'&&availability.story_generation?.durations?.includes(30)&&[...quality.options].some(o=>o.value==='480p')){
        // The presets select 480p; choosing a different resolution afterward
        // retains the manual scene workflow without claiming long-film optimization.
        installFilmLengthPreset(duration);
        const preset=duration.closest('main')?.querySelector('#neneFilmLength');
        preset?.addEventListener('change',()=>{if(preset.value!=='custom'){quality.value='480p';quality.dispatchEvent(new Event('change',{bubbles:true}));}});
      }
      if(quality.disabled)message('Story video creation is temporarily unavailable at 480p.');
    }catch(e){if(quality.isConnected)message('Story quality options are temporarily unavailable.');}
    return result;
  };
})();

