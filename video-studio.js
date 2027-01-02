/* Paid text and image video studio: no prototype grants or legacy submission. */
(() => {
  'use strict';
  let active = null;
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const fields = ['idea','style','shot','camera','lighting','motion','duration','resolution','ratio','audio','sound','dialogue','speechMode','ttsVoice','provider'];
  const el = (tag,text,cls) => {const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
  const displayValue=(name,value)=>name==='duration'?value+' seconds':name==='ratio'?({'16:9':'16:9 · Landscape','9:16':'9:16 · Portrait','1:1':'1:1 · Square','source':'Match source image'}[value]||value):value;
  function say(v,text,phase){
    if(active!==v||!v.root.isConnected)return;
    if(phase==='done'&&window.neneCreationReady)window.neneCreationReady(v.message,text,'videos',v.owner);
    else if(phase&&window.neneCreationStatus)window.neneCreationStatus(v.message,text,phase);
    else v.message.textContent=text;
  }
  function storageKey(v,suffix){return `nene_video_${v.mode}_${suffix}_v1:${v.owner}`;}
  function read(v,suffix,fallback){try{return JSON.parse(localStorage.getItem(storageKey(v,suffix))||'null')||fallback;}catch(_){return fallback;}}
  function write(v,suffix,value){localStorage.setItem(storageKey(v,suffix),JSON.stringify(value));}
  function lock(v,locked){for(const name of fields){v.form.elements[name].disabled=locked;const button=v.form.querySelector('[data-choice-for="'+name+'"]');if(button)button.disabled=locked;}if(v.file)v.file.disabled=locked;if(v.audioFile)v.audioFile.disabled=locked;if(v.form.elements.audio?.value==='Silent')v.form.elements.sound.disabled=true;v.review.disabled=locked;}
  function alive(v){return active===v && v.root.isConnected;}
  async function api(v,path,options={}){
    const retryable = v.mode === 'text' && ['/api/providers','/api/generation-availability','/api/pricing/quote'].includes(path);
    try {
      return await videoRequest(v,path,options);
    } catch (error) {
      if (!retryable || !(error.connectionFailure || [502,503,504].includes(error.status))) throw error;
      await new Promise(resolve => setTimeout(resolve, 400));
      if (!alive(v)) throw new Error('Video Studio was closed.');
      return videoRequest(v,path,options);
    }
  }
  // Phone photographs can take most of the normal 30s API deadline just to
  // upload. Only large references need a smaller transport copy; preserve
  // the original aspect ratio and alpha (PNG/WebP), and never upscale.
  const IMAGE_UPLOAD_TIMEOUT=120000, IMAGE_TRANSPORT_TARGET=1536*1024;
  function transportImage(data,image,mime){
    if(typeof data!=="string" || data.length<=(IMAGE_TRANSPORT_TARGET*4/3+64))return data;
    const width=image.naturalWidth,height=image.naturalHeight;
    if(!Number.isFinite(width)||!Number.isFinite(height)||width<1||height<1)return data;
    try{
      const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
      if(!ctx)return data;
      const format=mime==='image/jpeg'?'image/jpeg':'image/webp';
      for(const edge of [1920,1600,1280]){
        const scale=Math.min(1,edge/Math.max(width,height));
        canvas.width=Math.max(1,Math.round(width*scale));canvas.height=Math.max(1,Math.round(height*scale));
        ctx.drawImage(image,0,0,canvas.width,canvas.height);
        for(const quality of [0.9,0.82,0.74]){
          const result=canvas.toDataURL(format,quality);
          if(result.startsWith('data:'+format+';base64,') && result.length<=IMAGE_TRANSPORT_TARGET*4/3 && result.length<data.length)return result;
        }
      }
    }catch(_){/* An unsupported browser can still upload the original safely. */}
    return data;
  }
  async function videoRequest(v,path,options){
    const owner=await window.neneAuthGetUserId?.();
    const token=await window.neneAuthGetAccessToken?.();
    let subject;try{subject=JSON.parse(atob(token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/'))).sub;}catch(_){}
    if(!owner || !token || subject!==owner || owner!==v.owner || owner!==await window.neneAuthGetUserId?.())throw new Error('Sign in to the same account, then check your account again.');
    const base=new URL(window.NENE_DIRECTOR_CONFIG?.backendUrl||'');
    if(base.protocol!=='https:')throw new Error('The secure video service is not configured.');
    const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),path==='/api/image-upload'?IMAGE_UPLOAD_TIMEOUT:30000);
    try{
      const response=await fetch(base.href.replace(/\/$/,'')+path,{...options,cache:'no-store',signal:controller.signal,
        headers:{Authorization:'Bearer '+token,...options.headers}});
      const data=await response.json().catch(()=>({}));
      if(await window.neneAuthGetUserId?.()!==owner || v.owner!==owner)throw new Error('The account changed. Reopen Video Studio.');
      if(!response.ok){const raw=typeof data.detail==='string'?data.detail:'The video service could not complete this request.';const e=new Error(/LTX|Pixazo|Magic Hour|provider|durable|configuration|worker|database/i.test(raw)?'Video creation is temporarily unavailable. Please try again later.':raw);e.status=response.status;e.code=raw;throw e;}
      return data;
    }catch(error){if(error.name==='AbortError' || error.name==='TypeError'){
        const failure=new Error(path==='/api/image-upload'?(error.name==='AbortError'?'The image upload took too long. Your photo is still selected. Try again on a stronger connection.':'The image upload was interrupted. Your photo is still selected. Try again.'):error.name==='AbortError'?'The request timed out.':'NENE AI could not connect to the video service. Please try again in a moment.');
        failure.connectionFailure=true;
        throw failure;
      }
      throw error;}
    finally{clearTimeout(timer);}
  }
  function draft(v){const data={};for(const name of fields)data[name]=v.form.elements[name].value.trim();if(v.mode==='talking'){data.audioId=v.audioAsset?.source_audio_id||null;data.imageRevision=v.imageRevision||null;}return data;}
  function payload(v,d){
    if(!v.audioSupported)throw new Error('Sound settings are updating. Check availability again before generating.');
    if(!['AI scene sound','Silent'].includes(d.audio))throw new Error('Choose a supported sound setting.');
    if(!d.idea)throw new Error('Describe your scene or motion first.');
    let prompt=[d.idea,'Production preferences (the scene description takes priority):',
      `Style: ${d.style}. Shot: ${d.shot}. Camera: ${d.camera}. Lighting: ${d.lighting}. Motion: ${d.motion}.`,
      'Keep the main action clear and visual details consistent across frames.'].join('\n');
    if(window.NENEPromptAssist){const prepared=window.NENEPromptAssist.forGeneration(v.form.elements.idea,prompt);if(prepared===null)throw new Error('Review the enhanced prompt again after changing production controls.');prompt=prepared;}
    if(['image','talking'].includes(v.mode)){
      if(!v.imageData&&!v.sourceImageId)throw new Error('Choose a source image first.');
      prompt+='\nUse the supplied source image as the visual anchor. Preserve its subject and appearance while applying only the requested motion. Exact visual identity is not guaranteed.';
    }
    if(v.mode==='image'){
      prompt=[d.idea,
        'Animate the supplied photograph. Preserve the same person throughout: facial structure, eyes, nose, mouth, skin tone, age, hair, clothing and body proportions.',
        'Keep the original photographic appearance, lighting and background. Do not restyle, beautify, replace, morph or redraw the face. Apply only the requested movement, with natural small changes between frames.',
        'Camera direction: '+d.camera+'. Motion preference: '+d.motion+'.'
      ].join('\n');
    }
    if(d.audio==='AI scene sound'&&d.sound)prompt+='\nSound direction: '+d.sound;
    if(v.mode==='talking'){
      if(d.audio!=='AI scene sound')throw Error('Talking characters require sound.');
      prompt+='\nA single character faces the camera. Keep the mouth visible and synchronize natural lip movements to the speech. No subtitles or other speakers.';
      if(!v.audioAsset?.source_audio_id)throw Error('Create and approve a voice track, or upload a recording, before reviewing the video price.');
      if(d.speechMode==='Write dialogue'&&(!v.approvedSpeech||v.approvedSpeech.script!==d.dialogue||v.approvedSpeech.voice!==d.ttsVoice||v.approvedSpeech.id!==v.audioAsset.source_audio_id))throw Error('Create and approve the voice track for this script and voice first.');
      if(d.dialogue)prompt+='\nSpeech transcript for context only: '+d.dialogue;

    }
    if(prompt.length>5000)throw new Error('Shorten the prompt and sound description to fit within 5,000 characters.');
    const backup=d.provider==='magic-hour';
    if(backup && (!v.backupAvailable || v.mode==='talking'))throw Error('Video creation is unavailable for these settings. No video was submitted.');
    return {...(v.mode==='talking'?{source_audio_id:v.audioAsset.source_audio_id}:{}),generate_audio:d.audio==='AI scene sound',type:v.mode==='talking'?'audio-to-video':v.mode==='image'?'image-to-video':'text-to-video',provider:backup?'magic-hour':'ltx',model:backup?'minimax-h3':'ltx-2-5-fast',resolution:d.resolution,duration:v.mode==='talking'?v.audioAsset.billable_seconds:Number(d.duration),aspect_ratio:d.ratio==='source'?null:d.ratio,prompt};
  }
  async function checkAccount(v){
    if(v.busy)return;
    v.generate.disabled=true;v.quote=null;clearTimeout(v.timer);
    try{
      const owner=await window.neneAuthGetUserId?.();
      if(!owner){v.owner=null;say(v,'Sign in to review pricing and create a paid video.');return;}
      if(!alive(v))return;v.owner=owner;
      const state=await api(v,'/api/generation-availability');if(!alive(v))return;
      v.videoDurations=state.video_durations||{};
      v.backupAvailable=false;v.primaryAvailable=true;
      try{const catalog=await api(v,'/api/providers');if(!alive(v))return;if(Array.isArray(catalog.providers)){v.primaryAvailable=!catalog.providers.some(p=>p.id==='ltx'&&p.available===false);v.backupAvailable=catalog.providers.some(p=>p.id==='magic-hour'&&p.available===true);}}catch(_){}
      v.form.elements.provider.options[0].disabled=!v.primaryAvailable;
      v.backupOption.disabled=!v.backupAvailable||v.mode==='talking';
      v.syncResolution();v.updateProvider();
      v.accepting=state.accepting_requests===true;v.audioSupported=state.generate_audio_supported===true&&(v.mode!=='talking'||state.talking_character_supported===true);say(v,v.accepting?'Choose your options, then review the price.':'Video creation is temporarily unavailable. Your work has not been submitted and no credits were charged.');
      v.pending=read(v,'pending',null);
      if(v.pending?.payload && v.pending?.key && v.pending?.draft){
        v.form.elements.provider.value=v.pending.payload.provider==='magic-hour'?'magic-hour':'ltx';v.updateProvider();
        for(const name of fields)if(v.pending.draft[name]!==undefined){v.form.elements[name].value=v.pending.draft[name];const button=v.form.querySelector('[data-choice-for="'+name+'"]');if(button)button.textContent=displayValue(name,v.pending.draft[name]);}
        v.updateSpeechUI?.();lock(v,true);v.generate.textContent='Retry pending submission safely';v.generate.disabled=!v.accepting||!v.audioSupported;
        say(v,'A pending submission is saved on this device. Retry it with the same request key to avoid duplicate charges. '+(v.accepting?'':'Video creation is temporarily unavailable.'));
      }else{v.pending=null;lock(v,false);selectAvailableEngine(v);v.generate.textContent='Generate video';
        if(window.NENE_STANDARD_VIDEO_ONLY && v.mode !== 'talking' && !v.form.elements.resolution.value){
          v.review.disabled=true;
          v.form.querySelector('[data-choice-for="resolution"]').disabled=true;
          say(v,'480p video creation is temporarily unavailable. Please try again later.');
        }
      }
      restoreLatestVideo(v);if(v.mode==='talking')renderSpeechJobs(v);
    }catch(error){say(v,error.message);}
    finally{if(v.mode==='talking'&&v.owner&&alive(v)){renderSpeechJobs(v);try{const state=await api(v,'/api/speech/availability');if(!alive(v))return;v.speechAccepting=state.accepting_requests===true;if(!v.speechPending&&!v.approvedSpeech)speechSay(v,state.message||(v.speechAccepting?'Write your script and review the voice price.':'Voice generation is not enabled yet. No credits have been charged.'));}catch(e){speechSay(v,e.message);}}}
  }
  function selectAvailableEngine(v){
    const provider=v.form.elements.provider;
    const available=[...provider.options].find(option=>!option.disabled);
    if(provider.selectedOptions[0]?.disabled && available){
      provider.value=available.value;v.updateProvider();
    }
  }
  async function review(v){
    if(v.busy || v.pending)return;
    try{
      if(!await window.neneRequireAccount?.('Sign in to review your video.'))return;
      if(!v.owner)await checkAccount(v);
      v.busy=true;v.review.disabled=true;
      if(window.NENE_STANDARD_VIDEO_ONLY && v.mode !== 'talking' && (v.form.elements.resolution.value !== '480p' || !v.backupAvailable))throw Error('480p video creation is temporarily unavailable. Please try again later.');
      if(v.form.elements.provider.selectedOptions[0]?.disabled)throw Error('Video creation is temporarily unavailable. Please try again later.');
      const recordingData=v.audioData;
      if(v.mode==='talking'&&v.form.elements.speechMode.value==='Upload voice recording'&&!v.audioAsset){
        if(!v.audioData)throw Error('Choose a voice recording first.');
        const data=await api(v,'/api/speech-assets',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({data_uri:v.audioData})});
        if(data.private!==true||!UUID.test(data.source_audio_id)||!Number.isInteger(data.billable_seconds)||data.billable_seconds<2||data.billable_seconds>10)throw Error('A private voice upload could not be confirmed.');
        if(recordingData!==v.audioData)throw Error('The recording changed. Review its price again.');
        v.audioAsset=data;
      }
      if(v.mode==='text')window.NENEPromptAssist?.syncVideoControls?.(v.form.elements.idea);
      const d=draft(v),body=payload(v,d);v.busy=true;v.review.disabled=true;v.generate.disabled=true;
      const q=await api(v,'/api/pricing/quote',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({provider:body.provider,model:body.model,resolution:body.resolution,duration:body.duration})});
      const amount=Number(q.recommended_credits);
      if(!Number.isFinite(amount)||amount<=0)throw new Error('No valid paid price is available for this video.');
      if(!alive(v))return;
      if(JSON.stringify(d)!==JSON.stringify(draft(v)))throw Error('Your settings changed. Review the current price again.');
      v.quote={draft:JSON.stringify(d),body,cost:String(q.recommended_credits)};
      v.generate.textContent=`Generate video · ${q.recommended_credits} paid credits`;
      v.generate.disabled=!v.accepting||!v.audioSupported;
      say(v,`${q.recommended_credits} paid credits for this video.${body.type==='audio-to-video'?' Recording: '+v.audioAsset.duration_seconds+' seconds; priced for '+body.duration+' whole seconds.':''} Credits are reserved when you submit. ${v.accepting?'Review your brief, then choose Generate video.':'Paid generation is not enabled yet; nothing has been submitted.'}`);
    }catch(error){say(v,error.message);}finally{v.busy=false;if(alive(v)&&!v.pending)v.review.disabled=false;}
  }
  function rememberJob(v,id,title){
    if(!UUID.test(id))throw new Error('The server did not return a valid generation ID. Retry the saved submission safely.');
    const old=read(v,'jobs',[]);const jobs=Array.isArray(old)?old:[];
    write(v,'jobs',[{id,title},...jobs.filter(x=>x.id!==id)].slice(0,20));
  }
  async function submit(v){
    if(v.busy || !v.accepting || !v.audioSupported)return;
    if(!v.pending && (!v.quote || v.quote.draft!==JSON.stringify(draft(v)))){say(v,'Review the current price before generating.');return;}
    v.busy=true;v.generate.disabled=true;lock(v,true);
    let requestStarted=false;
    const hadPending=!!v.pending;
    try{
      if(!v.pending){
        v.pending={key:crypto.randomUUID(),uncertain:true,draft:draft(v),payload:{...v.quote.body,credit_limit:v.quote.cost,...(['image','talking'].includes(v.mode)&&v.sourceImageId?{source_image_id:v.sourceImageId}:{})}};
        // Persist before the request: uncertain responses can reuse the same key
        // after a page reload. Never persist tokens or signed video URLs.
      }
      if(['image','talking'].includes(v.mode)&&!v.pending.payload.source_image_id){
        // An upload is not billable, but there is no reason to spend mobile data
        // on it when the server already knows the reviewed video is unaffordable.
        say(v,'Checking your available video credits…');
        const wallet=await api(v,'/api/wallet/paid');
        const available=Number(wallet.video_available_credits??wallet.paid_available_credits);
        if(wallet.free_generation!==false||!Number.isFinite(available)||available<0)throw Error('Your available video credits could not be confirmed. Check availability and try again.');
        if(available<Number(v.pending.payload.credit_limit))throw Error('Not enough video credits. You need '+v.pending.payload.credit_limit+' credits and have '+available+'.');
        if(!alive(v)||v.owner!==await window.neneAuthGetUserId?.())throw Error('The account changed. Reopen Video Studio.');
        say(v,'Uploading your image securely… On a slow connection this may take up to 2 minutes.');
        const uploaded=await api(v,'/api/image-upload',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({data_uri:v.imageData})});
        if(uploaded.private!==true||!UUID.test(uploaded.source_image_id))throw new Error('A private image upload could not be confirmed. No video was submitted.');
        v.sourceImageId=uploaded.source_image_id;v.pending.payload.source_image_id=uploaded.source_image_id;
      }
      write(v,'pending',v.pending);
      requestStarted=true;
      say(v,'Submitting your video…');
      const result=await api(v,'/api/generations',{method:'POST',headers:{'Content-Type':'application/json','Idempotency-Key':v.pending.key},body:JSON.stringify(v.pending.payload)});
      if(!alive(v))return;
      rememberJob(v,result.generation_id,v.pending.draft.idea.slice(0,100));
      v.library.hidden=false;
      localStorage.removeItem(storageKey(v,'pending'));v.pending=null;v.quote=null;
      v.generate.textContent='Review price before creating another video';restoreLatestVideo(v);
      say(v,'Video submitted. Follow its progress in My Creations → Videos.');
      v.message.scrollIntoView?.({block:'center'});
      await poll(v,result.generation_id,0);
      try{await window.neneRefreshPaidWallet?.();}catch(_){}
    }catch(error){
      if(!requestStarted){
        v.pending=null;say(v,error.message+' No video was submitted. Review your settings before trying again.');return;
      }
      if(error.status===409 && error.code==='generation_engine_unavailable'){
        v.sourceImageId=v.pending.payload.source_image_id||null;
        v.form.elements.provider.selectedOptions[0].disabled=true;
        localStorage.removeItem(storageKey(v,'pending'));v.pending=null;v.quote=null;
        selectAvailableEngine(v);
        v.generate.textContent='Review price before generating';
        say(v,'No video was submitted and no credits were reserved. Review the current price to continue.');
        return;
      }
      const definiteRejection=[400,401,402,403,422].includes(error.status)||(error.status===409 && /price increased/i.test(error.message));
      if(definiteRejection && (!hadPending || (error.status===409 && /price increased/i.test(error.message)))){
        localStorage.removeItem(storageKey(v,'pending'));v.pending=null;v.quote=null;
        v.generate.textContent='Review price before generating';
      }else {
        if(v.pending){v.pending.uncertain=true;try{write(v,'pending',v.pending);}catch(_) {}}
        v.generate.textContent='Retry pending submission safely';
      }
      say(v,error.message+(v.pending?' Your submission is saved. Retry this same request safely.':''));
    }finally{
      v.busy=false;if(alive(v)){lock(v,!!v.pending);v.generate.disabled=!(v.pending&&v.accepting&&v.audioSupported);}
    }
  }
  function restoreLatestVideo(v){
    const jobs=read(v,'jobs',[]);
    if(v.mode==='talking'&&!v.selected&&Array.isArray(jobs))v.selected=jobs.find(job=>UUID.test(job.id))?.id||null;
    v.refresh.disabled=!v.selected;
    v.refresh.hidden=!v.selected;
  }
  async function media(v,id){
    const data=await api(v,`/api/generations/${id}/media-url`);if(!alive(v)||v.selected!==id)return;
    const url=new URL(data.url);if(url.protocol!=='https:')throw new Error('A secure video link is not available.');
    v.output.replaceChildren();const video=el('video');video.controls=true;video.playsInline=true;video.preload='metadata';video.style.width='100%';video.src=url.href;
    const download=el('a','Open / download video','btn');download.href=url.href;download.target='_blank';download.rel='noopener noreferrer';download.style.display='block';
    v.output.append(video,download);
    appendReport(v,id);
  }
  function appendReport(v,id){
    const report=el('button','Report AI content','btn');report.type='button';report.onclick=()=>window.neneOpenOutputReport?.({kind:'video',id,owner:v.owner});v.output.append(report);
  }
  function videoProgress(status){
    return ['queued','pending'].includes(status)?'Queued. Your video is waiting to start.':'Creating your video…';
  }
  async function poll(v,id,attempt){
    if(!alive(v)||!UUID.test(id))return;clearTimeout(v.timer);v.selected=id;v.refresh.disabled=false;v.refresh.hidden=false;
    try{
      const data=await api(v,`/api/generations/${id}`);if(!alive(v)||v.selected!==id)return;
      const job=data.generation||{};v.output.replaceChildren();
      if(job.status==='succeeded'){
        if(v.mode==='talking'){
          say(v,'Done. Your video is ready to play here or in My Creations → Videos.','done');try{await media(v,id);}catch(_){if(alive(v)&&v.selected===id)say(v,'Your video is saved. Open My Creations → Videos to watch or download it.','done');}
        }else{
          say(v,'Done. Check in My Creations for the finished video.','done');
          appendReport(v,id);
        }
        try{await window.neneRefreshPaidWallet?.();}catch(_){}return;
      }
      if(['failed','cancelled','canceled'].includes(job.status)){
        say(v,'Video generation failed. Check your wallet for restored credits. Creating another video is a separate paid request.');
        try{await window.neneRefreshPaidWallet?.();}catch(_){}return;
      }
      say(v,videoProgress(job.status)+' Follow your video in My Creations → Videos.',['queued','pending'].includes(job.status)?'queued':'video');
      if(attempt<120)v.timer=setTimeout(()=>poll(v,id,attempt+1),7000);
    }catch(error){say(v,error.message+' Your video is saved in My Creations → Videos. Tap Refresh selected video to check again.');}
  }
  function choose(v,title,select,trigger){
    const overlay=el('div',undefined,'video-choice-overlay'),panel=el('section',undefined,'video-choice-panel');panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');panel.setAttribute('aria-label',title);
    const heading=el('h2',title),group=el('div');group.setAttribute('role','radiogroup');group.setAttribute('aria-label',title);panel.append(heading,group);const buttons=[];
    const close=()=>{overlay.remove();if(trigger.isConnected)trigger.focus();};
    const options=[...select.options].filter(option=>option.value);
    for(const option of options){const button=el('button',displayValue(select.name,option.value),'video-choice-option');button.type='button';button.setAttribute('role','radio');button.setAttribute('aria-checked',String(option.value===select.value));button.onclick=()=>{if(!alive(v)||select.disabled){close();return;}select.value=option.value;trigger.textContent=displayValue(select.name,option.value);trigger.setAttribute('aria-label',title+': '+option.value);select.dispatchEvent(new Event('input',{bubbles:true}));select.dispatchEvent(new Event('change',{bubbles:true}));close();};group.append(button);buttons.push(button);}
    const cancel=el('button','Cancel','btn');cancel.type='button';cancel.onclick=close;panel.append(cancel);overlay.append(panel);document.body.append(overlay);overlay.onclick=e=>{if(e.target===overlay)close();};
    overlay.onkeydown=e=>{const list=[...buttons,cancel],index=list.indexOf(document.activeElement);if(e.key==='Escape'){e.preventDefault();close();}else if(e.key==='Tab'){e.preventDefault();list[(index+(e.shiftKey?-1:1)+list.length)%list.length].focus();}else if(['ArrowDown','ArrowRight','ArrowUp','ArrowLeft','Home','End'].includes(e.key)){e.preventDefault();const current=buttons.indexOf(document.activeElement);buttons[e.key==='Home'?0:e.key==='End'?buttons.length-1:(current+(['ArrowUp','ArrowLeft'].includes(e.key)?-1:1)+buttons.length)%buttons.length].focus();}};
    buttons[Math.max(0,options.findIndex(o=>o.value===select.value))]?.focus();
  }
  function speechDraft(v){return {text:v.form.elements.dialogue.value.trim(),voice:v.form.elements.ttsVoice.value};}
  function speechSay(v,text,phase){
    if(!alive(v))return;
    if(!v.libraryOnly&&phase==='done'&&window.neneCreationReady)window.neneCreationReady(v.voiceMessage,text,'voice',v.owner);
    else if(!v.libraryOnly&&phase&&window.neneCreationStatus)window.neneCreationStatus(v.voiceMessage,text,phase);
    else v.voiceMessage.textContent=text;
  }
  function renderSpeechJobs(v){
    if(!v.voiceOnly){
      v.voiceJobs.replaceChildren();const jobs=read(v,'speech_jobs',[]);
      for(const job of Array.isArray(jobs)?jobs:[]){if(!UUID.test(job?.id))continue;const b=el('button',job.text||'Saved voice track','btn');b.type='button';b.onclick=()=>pollSpeech(v,job,0);v.voiceJobs.append(b);}
    }
    const pending=read(v,'speech_pending',null);
    if(pending?.key&&pending?.body){
      v.speechPending=pending;v.form.elements.dialogue.value=pending.body.text;v.form.elements.ttsVoice.value=pending.body.voice;
      v.form.querySelector('[data-choice-for="ttsVoice"]').textContent=pending.body.voice;
      const count=v.root.querySelector('#voice-script-count');if(count)count.textContent=String(pending.body.text||'').length+' / 120 characters · saved request';
      v.voiceGenerate.textContent='Review availability to retry saved voice';v.voiceGenerate.disabled=true;speechSay(v,'A voice submission is pending. The saved script and voice shown here will be retried with the same spending limit and request key.');
    }
  }
  async function reviewSpeech(v){
    if(v.busy)return;
    try{
      if(!await window.neneRequireAccount?.('Sign in to create a voice track.'))return;
      if(!v.owner)await checkAccount(v);
      const pending=read(v,'speech_pending',null),d=pending?.body||speechDraft(v);
      if(!d.text||!d.voice)throw Error('Write your script and choose an AI voice preset first.');
      v.busy=true;v.voiceReview.disabled=true;v.voiceGenerate.disabled=true;
      const availability=await api(v,'/api/speech/availability');v.speechAccepting=availability.accepting_requests===true;
      const q=await api(v,'/api/speech/quote',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text:d.text,voice:d.voice})});
      if(!Number.isFinite(Number(q.recommended_credits))||Number(q.recommended_credits)<=0)throw Error('A valid speech price is unavailable.');
      if(!alive(v))return;
      if(!pending&&JSON.stringify(d)!==JSON.stringify(speechDraft(v)))throw Error('The script or voice changed. Review the voice price again.');
      v.speechQuote={draft:JSON.stringify(speechDraft(v)),cost:String(q.recommended_credits)};v.speechPending=pending;
      v.voiceGenerate.textContent=pending?'Retry saved voice submission safely':`Generate voice · ${q.recommended_credits} paid credits`;
      v.voiceGenerate.disabled=!v.speechAccepting;
      speechSay(v,`${pending?pending.body.credit_limit:q.recommended_credits} paid credits for the voice track only. Video creation is priced after you approve the speech.${v.speechAccepting?'':' Voice generation is not enabled yet; nothing has been submitted.'}`);
    }catch(e){speechSay(v,e.message);}finally{v.busy=false;if(alive(v))v.voiceReview.disabled=false;}
  }
  async function submitSpeech(v){
    if(v.busy||!v.speechAccepting)return;
    const pending=read(v,'speech_pending',null);
    if(!pending&&(!v.speechQuote||v.speechQuote.draft!==JSON.stringify(speechDraft(v)))){speechSay(v,'Review the current voice price first.');return;}
    v.busy=true;v.voiceGenerate.disabled=true;lock(v,true);let started=false;
    try{
      const request=pending||{key:crypto.randomUUID(),body:{...speechDraft(v),credit_limit:v.speechQuote.cost}};
      write(v,'speech_pending',request);v.speechPending=request;started=true;speechSay(v,'Creating your voice track…','voice');
      const result=await api(v,'/api/speech/generations',{method:'POST',headers:{'Content-Type':'application/json','Idempotency-Key':request.key},body:JSON.stringify(request.body)});
      if(!UUID.test(result.generation_id))throw Error('The voice job could not be confirmed. Retry this saved request.');
      const job={id:result.generation_id,text:request.body.text,voice:request.body.voice};
      const old=read(v,'speech_jobs',[]);write(v,'speech_jobs',[job,...(Array.isArray(old)?old:[]).filter(j=>j.id!==job.id)].slice(0,20));
      localStorage.removeItem(storageKey(v,'speech_pending'));v.speechPending=null;v.speechQuote=null;renderSpeechJobs(v);await pollSpeech(v,job,0);
    }catch(e){if(e.status===409&&/price increased/i.test(e.message)){localStorage.removeItem(storageKey(v,'speech_pending'));v.speechPending=null;v.speechQuote=null;started=false;}speechSay(v,e.message+(started?' The voice request is saved. Review availability and retry the same request safely.':''));}
    finally{v.busy=false;if(alive(v)){lock(v,!!v.pending);v.voiceGenerate.disabled=true;v.voiceGenerate.textContent='Review voice price / pending request';}}
  }
  async function pollSpeech(v,job,attempt){
    if(!alive(v))return;clearTimeout(v.speechTimer);v.speechSelected=job.id;v.approvedSpeech=null;v.audioAsset=null;v.quote=null;if(v.generate)v.generate.disabled=true;
    try{
      const result=await api(v,`/api/speech/generations/${job.id}`);if(!alive(v)||v.speechSelected!==job.id)return;
      if(v.libraryOnly){const label=v.root.querySelector('[data-voice-job="'+job.id+'"] .voice-track-status');if(label)label.textContent=voiceTrackStatus(result.status);}
      if(result.status==='succeeded'){
        const data=result.audio;if(data?.private!==true||!UUID.test(data.source_audio_id))throw Error('A private voice track could not be confirmed.');
        const url=new URL(data.url);if(url.protocol!=='https:')throw Error('A secure voice preview is unavailable.');
        v.voiceOutput.replaceChildren();const preview=el('audio');preview.controls=true;preview.src=url.href;preview.style.width='100%';v.voiceOutput.append(el('p',job.text),preview);
        const download=el('a','Open / download voice track','btn');download.id='voice-download';download.href=url.href;download.target='_blank';download.rel='noopener noreferrer';download.download='nene-ai-voice.wav';
        const refresh=el('button','Refresh voice link','btn');refresh.type='button';refresh.onclick=()=>pollSpeech(v,job,0);
        preview.onerror=()=>speechSay(v,'The voice preview could not load. Open the saved track in My Creations → AI Voice or refresh the link; no new voice will be generated.','done');
        const addToEditor=el('button','Add voiceover to Video Editor','btn gold');addToEditor.type='button';
        addToEditor.onclick=async()=>{
          if(addToEditor.disabled||!alive(v)||v.speechSelected!==job.id)return;
          const owner=v.owner;
          addToEditor.disabled=true;
          const controller=new AbortController();
          const timeout=setTimeout(()=>controller.abort(),30000);
          try{
            speechSay(v,'Opening your saved voiceover…');
            const latest=await api(v,`/api/speech/generations/${job.id}`);
            if(!alive(v)||v.speechSelected!==job.id||owner!==v.owner)return;
            if(latest.status!=='succeeded'||latest.audio?.private!==true||latest.audio.source_audio_id!==data.source_audio_id)throw Error('The saved voice track could not be confirmed.');
            const mediaUrl=new URL(latest.audio.url);
            if(mediaUrl.protocol!=='https:')throw Error('A secure voice link is unavailable.');
            const response=await fetch(mediaUrl.href,{signal:controller.signal,cache:'no-store',redirect:'error'});
            if(!response.ok)throw Error('The saved voiceover could not load.');
            const blob=await response.blob();
            if(!blob.size||blob.size>16*1024*1024)throw Error('The saved voiceover is empty or too large.');
            if(!alive(v)||v.speechSelected!==job.id||owner!==await window.neneAuthGetUserId?.())return;
            if(!window.neneOpenVideoEditor)throw Error('Video Editor could not load. Refresh NENE AI.');
            await window.neneOpenVideoEditor({owner,tool:'Audio',voiceFile:new File([blob],'nene-ai-voiceover.wav',{type:'audio/wav'})});
          }catch(error){
            if(alive(v)&&v.speechSelected===job.id)speechSay(v,error.message+' You can still download the track.');
          }finally{
            clearTimeout(timeout);addToEditor.disabled=false;
          }
        };
        v.voiceOutput.append(download,refresh,addToEditor);
        const report=el('button','Report AI content','btn');report.type='button';report.onclick=()=>window.neneOpenOutputReport?.({kind:'voice',id:job.id,owner:v.owner});v.voiceOutput.append(report);
        if (v.voiceOnly && window.NENE_STANDARD_VIDEO_ONLY) {
          const useVoice = el('button','Use voice with a 480p video','btn gold');
          useVoice.type = 'button';
          useVoice.onclick = () => {if(alive(v)&&v.speechSelected===job.id)window.neneOpenLipSync({resolution:'480p', voiceId:data.source_audio_id});};
          v.voiceOutput.append(useVoice);
          speechSay(v,'Voice ready. It is saved in My Creations → AI Voice. You can still listen here or use it with a video.','done');
          try { await window.neneRefreshPaidWallet?.(); } catch (_) {}
          return;
        }
        if(v.libraryOnly){
          const open=el('button','Use this voice in AI Voice','btn gold');open.type='button';
          open.onclick=()=>{if(alive(v)&&v.speechSelected===job.id)window.neneOpenVideoStudio('talking',{voiceOnly:true,savedVoice:{owner:v.owner,job}});};
          v.voiceOutput.append(open);speechSay(v,'Voice ready. You can listen, download or use this saved track.');
          return;
        }
        const approve=el('button',v.voiceOnly?'Animate a character with this voice':'Use this voice and script for video','btn gold');approve.type='button';approve.id='voice-approve';approve.disabled=data.can_animate!==true;
        approve.onclick=()=>{if(!alive(v)||v.speechSelected!==job.id)return;v.form.elements.dialogue.value=job.text;v.form.elements.ttsVoice.value=job.voice;v.form.querySelector('[data-choice-for="ttsVoice"]').textContent=job.voice;if(v.animationDetails)v.animationDetails.open=true;v.audioAsset=data;v.approvedSpeech={script:job.text,voice:job.voice,id:data.source_audio_id};v.quote=null;v.generate.disabled=true;speechSay(v,'Voice approved. Review the video price below; the saved voice will be used without another voice-generation charge.');};v.voiceOutput.append(approve);
        speechSay(v,data.can_animate?`Voice ready · ${data.duration_seconds} seconds. Listen, approve it, then review the video price.`:'Voice ready. This track is outside the 2–10 second video limit. Shorten or split the script before creating another paid voice track.','done');
        try{await window.neneRefreshPaidWallet?.();}catch(_){}return;
      }
      if(result.status==='failed'){speechSay(v,'Voice creation failed. Check your wallet for released credits. A new voice is a separate paid request.');return;}
      if(v.libraryOnly&&['cancelled','canceled'].includes(result.status)){speechSay(v,'Voice creation was cancelled.');return;}
      speechSay(v,'Voice status: '+result.status+'. This saved job is being checked; no replacement is submitted.','voice');
      if(attempt<120)v.speechTimer=setTimeout(()=>pollSpeech(v,job,attempt+1),5000);
    }catch(e){speechSay(v,e.message+(v.voiceOnly?' Open My Creations → AI Voice to check the same job again.':' Use Saved voice tracks to check the same job again.'));}
  }
  function voiceTrackStatus(status){
    return status==='succeeded'?'Done':status==='failed'?'Failed':['cancelled','canceled'].includes(status)?'Cancelled':status?'Creating':'Check status';
  }
  window.neneLoadSavedVoiceTracks=async function(root){
    if(!root?.isConnected)return;
    if(active){clearTimeout(active.timer);clearTimeout(active.speechTimer);}
    const v={root,owner:null,mode:'talking',voiceOnly:true,libraryOnly:true,speechSelected:null};
    active=v;
    const list=el('div',undefined,'list'),summary=el('p','Loading your saved voice tracks…','subtitle');
    const more=el('button','Load more voice tracks','btn');more.type='button';more.hidden=true;
    v.voiceMessage=el('p','','subtitle');v.voiceMessage.id='voice-message';v.voiceMessage.setAttribute('role','status');
    v.voiceOutput=el('div');v.voiceOutput.id='voice-output';
    root.replaceChildren(summary,list,more,v.voiceMessage,v.voiceOutput);
    const create=el('button','Create a new voice track','btn gold');create.type='button';create.onclick=()=>window.openFeature('voice');root.append(create);
    const seen=new Set();
    const add=tracks=>{
      for(const job of tracks){
        if(!UUID.test(job?.id)||seen.has(job.id))continue;
        seen.add(job.id);
        const card=el('article',undefined,'block');card.dataset.voiceJob=job.id;
        const status=el('span',voiceTrackStatus(job.status),'voice-track-status');
        const open=el('button',job.status==='succeeded'?'Open voice track':'Check voice track','btn');open.type='button';
        card.append(el('b',job.text||'Saved voice track'),el('p','AI Voice'+(job.voice?' · '+job.voice:''),'subtitle'),status,open);
        open.onclick=()=>{
          if(!alive(v))return;
          v.voiceOutput.replaceChildren();v.voiceMessage.textContent='Checking your voice track…';
          card.after(v.voiceMessage,v.voiceOutput);void pollSpeech(v,job,0);
        };
        list.append(card);
      }
    };
    async function load(offset=0){
      if(!alive(v))return;
      more.disabled=true;
      try{
        if(!v.owner)v.owner=await window.neneAuthGetUserId?.();
        if(!alive(v))return;
        if(!v.owner){summary.textContent='Sign in to see your saved voice tracks.';create.textContent='Open AI Voice';return;}
        const data=await api(v,'/api/speech/generations?limit=50&offset='+offset);
        if(!alive(v))return;
        if(!Array.isArray(data.tracks))throw Error('Voice library is unavailable.');
        add(data.tracks);
        summary.textContent=seen.size?'':'No saved voice tracks yet.';
        const next=data.next_offset;more.hidden=!Number.isInteger(next)||next<=offset;
        more.onclick=()=>load(next);
      }catch(_){
        if(!alive(v))return;
        let owner;try{owner=await window.neneAuthGetUserId?.();}catch(_){}
        if(!alive(v))return;
        if(!owner||owner!==v.owner){summary.textContent='Your voice library could not load. Sign in or tap Refresh to try again.';return;}
        if(offset===0){const jobs=read(v,'speech_jobs',[]);add(Array.isArray(jobs)?jobs:[]);}
        summary.textContent=seen.size?'The account library could not load. Showing available tracks saved on this device.':'Your voice library could not load. Tap Refresh to try again.';
        more.hidden=true;
      }finally{more.disabled=false;}
    }
    await load();
  };
  window.neneLoadPendingVideos=async function(root){
    if(!root)return;
    root.textContent='Checking pending videos…';
    try{
      const owner=await window.neneAuthGetUserId?.();
      if(!root.isConnected)return;
      if(!owner){root.textContent='Sign in to see your pending videos.';return;}
      const modes=['text','image','talking','edit'];
      const jobs=modes.flatMap(mode=>read({owner,mode},'jobs',[]));
      const unique=[...new Map(jobs.filter(job=>UUID.test(job?.id)).map(job=>[job.id,job])).values()].slice(0,20);
      root.replaceChildren();
      if(!unique.length){root.textContent='No pending videos on this device.';return;}
      const stopped=document.getElementById('neneStoppedVideos');
      let tracked=unique;
      async function update(){
        if(!root.isConnected || await window.neneAuthGetUserId?.()!==owner)return;
        const results=await Promise.allSettled(tracked.map(async job=>({
          job,status:(await api({owner},'/api/generations/'+job.id)).generation?.status
        })));
        if(!root.isConnected || await window.neneAuthGetUserId?.()!==owner)return;
        const wasPending=root.dataset.tracking==='true';
        const activeJobs=[];
        let newlyFinished=false;
        for(const [i,result] of results.entries()){
          const job=tracked[i],status=result.value?.status;
          let card=root.querySelector('[data-job="'+job.id+'"]');
          if(status==='succeeded'){card?.remove();if(wasPending)newlyFinished=true;continue;}
          if(!card){
            card=el('article',undefined,'block');card.dataset.job=job.id;
            card.append(el('b',job.title||'Video generation'),el('p','','subtitle'));root.append(card);
          }
          if(['failed','cancelled','canceled'].includes(status)){
            card.lastChild.textContent=(status==='failed'?'Video creation failed.':'Video creation cancelled.')+' Check your wallet for the credit balance before starting another video.';
            if(stopped){
              stopped.querySelector('.list').append(card);
              stopped.hidden=false;
            }
            continue;
          }
          card.lastChild.textContent=status?videoProgress(status):'Status unavailable. Tap Refresh to check this video again.';
          activeJobs.push(job);
        }
        if(!root.childElementCount)root.textContent='No pending videos on this device.';
        if(newlyFinished)await window.neneLoadFinishedVideos(document.getElementById('neneFinishedVideos'));
        tracked=activeJobs;
        if(tracked.length && root.isConnected){
          root.dataset.tracking='true';
          setTimeout(()=>update().catch(()=>{}),Math.max(10000,tracked.length*2000));
        }
      }
      await update();
    }catch(_){if(root.isConnected)root.textContent='Pending videos could not load. Tap Refresh to try again.';}
  };
  // Alternate recovery is authenticated and bounded by the API. Never
  // send the account token to the external storage host or persist media URLs.
  async function recoverSavedVideo(owner,id,stillOwned,signal){
    const token=await window.neneAuthGetAccessToken?.();let subject;
    try{subject=JSON.parse(atob(token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/'))).sub;}catch(_){}
    if(!token||subject!==owner||!await stillOwned()||signal.aborted||!UUID.test(id))throw Error('Preview closed.');
    const base=new URL(window.NENE_DIRECTOR_CONFIG?.backendUrl||'');
    if(base.protocol!=='https:'||base.username||base.password)throw Error('Secure recovery unavailable.');
    const response=await fetch(new URL('/api/generations/'+id+'/media-recovery',base).href,{headers:{Authorization:'Bearer '+token},signal,cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer'});
    const length=Number(response.headers.get('content-length'));
    if(!response.ok||response.status!==200||!Number.isSafeInteger(length)||length<12||length>16*1024*1024||response.headers.get('content-type')?.split(';')[0]!=='video/mp4')throw Error('Saved video recovery unavailable.');
    if(!await stillOwned()||signal.aborted)throw Error('Preview closed.');
    const blob=await response.blob();
    if(signal.aborted||!await stillOwned()||blob.size!==length||blob.type.split(';')[0]!=='video/mp4')throw Error('Incomplete video recovery.');
    return blob;
  }
  window.neneLoadFinishedVideos=async function(root){
    if(!root)return;
    root.textContent='Loading your finished videos…';
    const request=Symbol();
    root.videoRequest=request;
    const current=()=>root.isConnected && root.videoRequest===request;
    try{
      const owner=await window.neneAuthGetUserId?.();
      if(!current())return;
      if(!owner){root.textContent='Sign in to see your finished videos.';return;}
      const data=await api({owner},'/api/generations?include_expired=true');
      if(!current())return;
      const videos=Array.isArray(data.videos)?data.videos.filter(video=>UUID.test(video.id)):[];
      root.replaceChildren();
      if(!videos.length){root.textContent='No finished videos yet.';return;}
      const releases=[];
      const dispose=()=>{libraryObserver.disconnect();window.removeEventListener('nene-auth-changed',authChanged);for(const release of releases)release();};
      const libraryObserver=new MutationObserver(()=>{if(!current())dispose();});
      const authChanged=async()=>{if(!current()||owner!==await window.neneAuthGetUserId?.())dispose();};
      libraryObserver.observe(document.getElementById('screen')||document.body,{childList:true,subtree:true});
      window.addEventListener('nene-auth-changed',authChanged);
      for(const [index, item] of videos.entries()){
        const card=el('article',undefined,'block');
        const title=(item.title||'').split(/Production preferences|Production guidance/)[0].trim().replace(/^Scene brief:\s*/,'')||'Finished video';
        if(item.cloud_expired===true){
          card.append(el('p',title,'subtitle'),el('p','Online recovery ended. Find the downloaded video in your Gallery.','subtitle'));
          root.append(card);continue;
        }
        const player=el('video');
        player.controls=true;player.playsInline=true;player.preload='metadata';
        player.style.cssText='width:100%;aspect-ratio:16/9;background:#000;border-radius:12px';
        player.setAttribute('aria-label',title);
        // Native player downloads can reuse a short-lived playback URL. Keep
        // the explicit owner-checked download button as the single save route.
        player.setAttribute('controlslist','nodownload');
        player.addEventListener('contextmenu',event=>event.preventDefault());
        const play=el('button','▶ Play video','btn');
        play.type='button';
        const status=el('p',undefined,'subtitle');status.setAttribute('role','status');
        // Only a user-requested preview may recover bytes locally. A failed
        // thumbnail preload must not download every video in the library.
        let revision=0,mode='idle',requested=false,deadline=null,transfer=null,localURL=null,recoveredBlob=null;
        const owned=async()=>current()&&card.isConnected&&owner===await window.neneAuthGetUserId?.()&&current()&&card.isConnected;
        const still=async attempt=>attempt===revision&&await owned();
        function clearDeadline(){clearTimeout(deadline);deadline=null;}
        function release(){
          revision++;requested=false;mode='idle';clearDeadline();transfer?.abort();transfer=null;
          if(localURL){URL.revokeObjectURL(localURL);localURL=null;}recoveredBlob=null;
          player.removeAttribute('src');
        }
        releases.push(release);
        async function privateLink(attempt){
          const media=await api({owner},`/api/generations/${item.id}/media-url`);
          if(!await still(attempt))throw Error('Preview closed.');
          const url=new URL(media.url);
          if(url.protocol!=='https:'||url.username||url.password)throw Error('Invalid private playback URL.');
          return url.href;
        }
        async function recover(attempt){
          if(!requested||mode!=='direct'||attempt!==revision)return;
          mode='recovering';clearDeadline();play.disabled=true;
          status.textContent='Reconnecting to your saved video… No extra credits are charged.';
          const controller=new AbortController();transfer=controller;
          const timeout=setTimeout(()=>controller.abort(),30000);
          try{
            if(!await still(attempt))return;
            player.removeAttribute('src');
            const blob=await recoverSavedVideo(owner,item.id,()=>still(attempt),controller.signal);
            if(!await still(attempt))return;
            if(controller.signal.aborted)throw Error('Preview timed out.');
            recoveredBlob=blob;localURL=URL.createObjectURL(blob);mode='local';player.src=localURL;
            status.textContent='Your saved video is ready to play.';
            Promise.resolve(player.play()).catch(()=>{if(attempt===revision&&mode==='local'&&current())status.textContent='Tap the play control on the video.';});
          }catch(_){if(await still(attempt)){mode='failed';status.textContent='The saved video could not load. Tap Play video to retry or Download video. No extra credits are charged.';}}
          finally{clearTimeout(timeout);if(transfer===controller)transfer=null;if(attempt===revision&&current())play.disabled=false;}
        }
        function watch(attempt){clearDeadline();deadline=setTimeout(()=>{if(attempt===revision&&mode==='direct'&&requested)void recover(attempt);},10000);}
        const load=async autoplay=>{
          if(autoplay&&mode==='recovering')return;
          if(autoplay&&localURL){try{if(await owned())await player.play();}catch(_){if(current())status.textContent='Tap the play control on the video.';}return;}
          const attempt=++revision;requested=autoplay;mode='direct';clearDeadline();play.disabled=true;
          try{
            const url=await privateLink(attempt);
            if(!await still(attempt))return;
            if(player.src!==url)player.src=url;
            status.textContent=autoplay?'Loading your saved video…':'';
            if(autoplay){
              watch(attempt);
              Promise.resolve(player.play()).catch(error=>{
                if(attempt!==revision||mode!=='direct'||!current())return;
                if(error?.name==='NotAllowedError'){clearDeadline();status.textContent='Tap the play control on the video.';}
                else void recover(attempt);
              });
            }
          }catch(_){if(await still(attempt)&&autoplay){mode='failed';status.textContent='The video could not load. Tap Play video to retry. No extra credits are charged.';}
          }finally{if(attempt===revision&&current()&&mode!=='recovering')play.disabled=false;}
        };
        player.onplay=()=>{if(mode==='direct'&&!requested){requested=true;watch(revision);}};
        player.onplaying=()=>{clearDeadline();if(current())status.textContent='';};
        player.onpause=()=>{if(mode==='direct'&&player.readyState>=2)clearDeadline();};
        player.onerror=()=>{
          if(!current())return;
          if(mode==='direct'&&requested)void recover(revision);
          else if(mode==='local'){
            release();mode='failed';play.disabled=false;status.textContent='Playback is unavailable on this device. Try Download video or Play video again. No extra credits are charged.';
          }else if(mode!=='recovering')status.textContent='Playback could not load. Tap Play video to refresh access.';
        };
        play.onclick=()=>load(true);
        const download=el('button','Download video','btn gold');
        download.type='button';
        const downloadStatus=el('p',undefined,'subtitle');
        downloadStatus.setAttribute('role','status');
        download.onclick=async()=>{
          if(download.disabled)return;
          download.disabled=true;
          downloadStatus.textContent='Preparing your video download…';
          const stillOwned=async()=>current()&&owner===await window.neneAuthGetUserId?.();
          try{
            if(!await stillOwned())return;
            const filename='NENE-AI-'+item.id+'.mp4';
            // Retrieve and validate the whole file while a fresh private URL
            // is valid. The Android document picker must not depend on a
            // remote link remaining valid while the user chooses a folder.
            const controller=new AbortController();
            const timer=setTimeout(()=>controller.abort(),180000);
            let blob=recoveredBlob;
            try{
              if(!blob){
              for(let attempt=0;attempt<2;attempt++){
                if(!await stillOwned())return;
                const media=await api({owner},`/api/generations/${item.id}/media-url`);
                const url=new URL(media.url);
                if(url.protocol!=='https:'||url.username||url.password)throw Error('Invalid private download URL.');
                if(!await stillOwned())return;
                const response=await fetch(url.href,{credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',signal:controller.signal});
                // Storage reports expired private links as 400, 401 or 403.
                // Obtain a new signed URL only once instead of retrying a
                // stale link or extending its public lifetime.
                if(!response.ok){
                  if(attempt===0&&[400,401,403].includes(response.status))continue;
                  throw Error('Video transfer failed.');
                }
                if(response.status!==200)throw Error('Incomplete video transfer.');
                blob=await response.blob();
                const length=Number(response.headers.get('content-length'));if(length>0&&blob.size!==length)throw Error('Incomplete video transfer.');
                break;
              }
              }
            }catch(_){
              if(!await stillOwned())return;
              downloadStatus.textContent='Recovering your saved video… No extra credits are charged.';
              const retry=new AbortController(),retryTimer=setTimeout(()=>retry.abort(),30000);
              try{blob=await recoverSavedVideo(owner,item.id,stillOwned,retry.signal);}
              finally{clearTimeout(retryTimer);}
            }finally{clearTimeout(timer);}
            if(!blob?.size||blob.type.split(';')[0]!=='video/mp4')throw Error('Invalid video file.');
            if(!await stillOwned())return;
            const objectUrl=URL.createObjectURL(blob);
            // Existing installed app reads this local blob immediately and
            // writes its bytes through Android's document picker. No network
            // fetch of an expired video URL occurs after the picker opens.
            if(window.NENENormalDownload && typeof window.neneSaveVerified==='function' && blob.size<=160*1024*1024){
              try{await window.NENENormalDownload.verifiedAndroid({owner,id:item.id,blob,url:objectUrl,filename,status:downloadStatus,retention:item.generation_type!=='ai-video-edit'});return;}
              finally{URL.revokeObjectURL(objectUrl);}
            }
            if(typeof window.neneSave==='function'){
              let accepted=false;
              try{
                accepted=window.neneSave(objectUrl,filename);
                downloadStatus.textContent=accepted
                  ?'Video ready. Choose Downloads or another folder, then tap Save. Check your Files app if it does not appear in Gallery.'
                  :'Another download may be in progress. Finish or cancel it, then try again.';
              }finally{
                if(accepted)setTimeout(()=>URL.revokeObjectURL(objectUrl),60000);
                else URL.revokeObjectURL(objectUrl);
              }
              return;
            }
            const link=el('a');
            link.href=objectUrl;link.download=filename;
            card.append(link);
            try{link.click();}finally{link.remove();setTimeout(()=>URL.revokeObjectURL(objectUrl),60000);}
            downloadStatus.textContent='Download started. Check Files → Downloads on your device.';
            if(item.generation_type!=='ai-video-edit')window.NENENormalDownload?.offerBrowserVerification({owner,id:item.id,blob,status:downloadStatus});
          }catch(_){
            if(await stillOwned())downloadStatus.textContent='Could not download the video. Try again. No extra credits are charged.';
          }finally{if(current())download.disabled=false;}
        };
        const report=el('button','Report AI content','btn');report.type='button';
        report.onclick=()=>window.neneOpenOutputReport?.({kind:'video',id:item.id,owner});
        const remove=el('button','Delete video','btn');
        remove.type='button';
        remove.onclick=async()=>{
          if(!window.confirm('Remove “'+title+'” from My Creations?'))return;
          remove.disabled=true;
          try{
            await api({owner},'/api/generations/'+item.id,{method:'DELETE'});
            if(current())await window.neneLoadFinishedVideos(root);
          }catch(error){status.textContent=error.message;remove.disabled=false;}
        };
        card.append(player,el('p',title,'subtitle'),play,status,download,downloadStatus,report,remove);
        root.append(card);
        if(item.generation_type!=='ai-video-edit')void window.NENENormalDownload?.restoreStatus({owner,id:item.id,kind:'video',status:downloadStatus});
        if(index===0)void load(false);
      }
    }catch(_){if(current())root.textContent='Your videos could not load. Reopen My Creations to try again.';}
  };
  window.neneOpenVideoStudio=async function(mode='text',options={}){
    if(!['text','image','talking'].includes(mode))return;
    if(active?.busy){toast('Please wait for the current video request.');return;}
    if(active){clearTimeout(active.timer);clearTimeout(active.speechTimer);}
    const root=el('main'),v={root,mode,voiceOnly:mode==='talking'&&options.voiceOnly===true,owner:null,quote:null,pending:null,accepting:false,busy:false,imageData:null,sourceImageId:null};active=v;
    setNav('create');const back=el('button','‹','back');back.type='button';back.setAttribute('aria-label','Back to Create');back.onclick=()=>{clearTimeout(v.timer);clearTimeout(v.speechTimer);active=null;renderCreateHub();};
    const heading=el('div',undefined,'toolhead');heading.append(back,el('h1',mode==='talking'?(v.voiceOnly?'AI Voice':'Talking Character'):mode==='image'?'Image → Video':'Text → Video'));root.append(heading,
      el('p',mode==='talking'?(v.voiceOnly?'Turn a short script into a voice track. Preview and download it, then optionally animate a character.':'Give your character dialogue or a voice recording.'):mode==='image'?'Bring your image to life with a clear motion brief.':'Describe your scene. Choose your look. Create your video.','subtitle'));
    v.form=el('form');v.form.onsubmit=e=>e.preventDefault();
    if(['image','talking'].includes(mode)){
      const label=el('label','Source image','label');v.file=el('input');v.file.type='file';v.file.accept='image/png,image/jpeg,image/webp';v.file.id='video-source';label.htmlFor=v.file.id;
      const hint=el('p','PNG, JPEG or WebP · up to 7 MB. Uploaded privately when you submit.','subtitle');const preview=el('img');preview.alt='Your source image';preview.style.cssText='display:none;max-height:200px;max-width:100%;border-radius:14px';
      v.file.onchange=async()=>{v.imageRevision=crypto.randomUUID();v.imageData=null;v.sourceImageId=null;v.quote=null;v.generate.disabled=true;preview.style.display='none';const file=v.file.files?.[0];if(!file)return;
        try{if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>7*1024*1024)throw Error('Choose a PNG, JPEG or WebP up to 7 MB.');
          const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(Error('The image could not be read.'));reader.readAsDataURL(file);});
          const decoded=await new Promise((resolve,reject)=>{const image=new Image();image.onload=()=>resolve(image);image.onerror=()=>reject(Error('Choose an image your browser can open.'));image.src=data;});
          if(!alive(v)||v.file.files?.[0]!==file)return;
          v.imageData=transportImage(data,decoded,file.type);preview.src=data;preview.style.display='block';say(v,'Image ready. Review the price when your motion brief is complete.');
        }catch(error){say(v,error.message);}
      };v.form.append(label,v.file,hint,preview);v.preview=preview;
    }
    const dialogue=el('textarea');dialogue.name='dialogue';dialogue.id='talking-dialogue';dialogue.maxLength=120;
    const speechMode=el('select');speechMode.name='speechMode';speechMode.hidden=true;
    for(const value of ['Write dialogue','Upload voice recording']){const option=el('option',value);option.value=value;speechMode.append(option);}
    if(mode==='talking'){
      const label=el('label','What should your character say?','label');label.htmlFor=dialogue.id;v.dialogueLabel=label;dialogue.placeholder='Write a short line, or add a transcript for your recording…';
      const choice=el('button','Write dialogue','video-choice');choice.type='button';choice.dataset.choiceFor='speechMode';choice.setAttribute('aria-label','Speech input');choice.onclick=()=>choose(v,'Speech input',speechMode,choice);
      const hint=el('p','Your script becomes a separate AI-generated voice track. Listen and approve the speech before animating your character. Voice creation and video generation have separate paid credit reviews.','notice');
      v.audioFile=el('input');v.audioFile.id='talking-recording';v.audioFile.type='file';v.audioFile.accept='audio/wav,audio/mpeg,audio/mp4,audio/ogg,.m4a';
      const recordingLabel=el('label','Voice recording · WAV, MP3, M4A or OGG · 2–10 seconds · up to 8 MB','label');recordingLabel.htmlFor=v.audioFile.id;
      v.audioFile.onchange=async()=>{v.audioAsset=null;v.audioData=null;v.quote=null;v.generate.disabled=true;const file=v.audioFile.files?.[0];if(!file)return;try{if(file.size>8*1024*1024)throw Error('Choose audio up to 8 MB.');const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(Error('The recording could not be read.'));reader.readAsDataURL(file);});if(!alive(v)||v.audioFile.files?.[0]!==file)return;v.audioData=String(data).replace(/^data:[^;]*/, 'data:audio/wav');say(v,'Recording ready. Review price to validate its length and upload it privately.');}catch(e){say(v,e.message);}};
      v.speechHint=hint;v.form.append(choice,label,dialogue,speechMode,hint,recordingLabel,v.audioFile);v.recordingLabel=recordingLabel;
    }else{dialogue.hidden=true;v.form.append(dialogue,speechMode);}
    const ttsVoice=el('select');ttsVoice.name='ttsVoice';ttsVoice.hidden=true;
    for(const value of ['', 'Anne Hathaway','Morgan Freeman','David Attenborough']){const option=el('option',value||'Choose an AI voice preset');option.value=value;ttsVoice.append(option);}
    v.form.append(ttsVoice);
    if(mode==='talking'){
      v.speechBox=el('section');v.speechBox.className='block';
      const voiceChoice=el('button','Choose an AI voice preset','video-choice');voiceChoice.type='button';voiceChoice.dataset.choiceFor='ttsVoice';voiceChoice.setAttribute('aria-label','AI voice preset');voiceChoice.onclick=()=>choose(v,'AI voice preset',ttsVoice,voiceChoice);
      v.voiceReview=el('button','Review voice price','btn');v.voiceReview.type='button';v.voiceReview.id='voice-review';v.voiceReview.onclick=()=>reviewSpeech(v);
      v.voiceGenerate=el('button','Generate voice track','btn gold');v.voiceGenerate.type='button';v.voiceGenerate.id='voice-generate';v.voiceGenerate.disabled=true;v.voiceGenerate.onclick=()=>submitSpeech(v);
      v.voiceMessage=el('p','AI voice presets are synthetic voices. Voice creation is paid separately from animation.','notice');v.voiceMessage.id='voice-message';v.voiceMessage.setAttribute('role','status');
      v.voiceOutput=el('div');v.voiceOutput.id='voice-output';v.voiceJobs=el('div');v.voiceJobs.id='voice-jobs';
      const count=el('p','0 / 120 characters · short scripts help control cost.','subtitle');count.id='voice-script-count';dialogue.addEventListener('input',()=>{count.textContent=dialogue.value.length+' / 120 characters · short scripts help control cost.';});
      v.speechBox.append(count,voiceChoice,v.voiceMessage,v.voiceReview,v.voiceGenerate,v.voiceOutput);
      if(v.voiceOnly){
        const saved=el('button','Open AI Voice in My Creations','btn');saved.type='button';saved.onclick=()=>{if(!v.busy)window.renderCreations('voice');};v.speechBox.append(saved);
      }else v.speechBox.append(el('h3','Saved voice tracks'),v.voiceJobs);
      v.form.append(v.speechBox);
      for(const input of [dialogue,ttsVoice]){input.addEventListener('input',()=>{v.speechQuote=null;v.approvedSpeech=null;v.audioAsset=null;v.voiceGenerate.disabled=true;v.voiceGenerate.textContent='Review voice price before generating';});}
    }
    const block=el('div',undefined,'block'),label=el('label',mode==='image'?'Describe the motion':'Your prompt','label'),input=el('textarea');input.id='prompt';input.name='idea';input.maxLength=10000;input.placeholder=mode==='image'?'What should move? Describe the action and camera direction…':'Describe the subject, action, setting and mood…';label.htmlFor=input.id;block.append(label,input);
    if(mode==='text'||mode==='image'){const assist=el('button','✦ Nene Prompt Helper','btn nene-prompt-launch');assist.type='button';assist.onclick=()=>window.enhanceNenePrompt?.(mode==='image'?'image':'video');block.append(assist,el('small','Choose your visual direction, preview and edit your prompt. No credits used.','subtitle'));}v.form.append(block);
    const idFor={style:'neneStyle',shot:'neneShot',camera:'neneCamera',lighting:'neneLighting',motion:'neneMotion',duration:'neneDuration',resolution:'neneResolution',ratio:'neneAspectRatio',audio:'neneAudio'};
    const standardOnly = window.NENE_STANDARD_VIDEO_ONLY && (mode === 'image' || mode === 'text');
    const group=el('div',undefined,'video-options');
    for(const [name,label,options] of [['style','Visual style',['Cinematic','Photorealistic','Animated','3D','Documentary']],['shot','Framing',['Medium shot','Close-up','Wide establishing shot','Tracking shot']],['camera','Camera',['Smooth cinematic camera','Static locked camera','Slow dolly-in','Gentle tracking shot','Slow orbit']],['lighting','Lighting',['Natural cinematic lighting','Golden-hour lighting','Soft diffused lighting','Dramatic high-contrast lighting']],['motion','Motion',['Natural, realistic movement','Slow, elegant movement','Subtle movement with stable framing','Energetic dynamic movement']],['duration','Duration',['6','8','10']],['resolution','Resolution',standardOnly ? [] : ['720p','1080p']],['ratio','Format',['16:9','9:16','1:1']],['audio','Sound',['AI scene sound','Silent']]]){
      const block=el('div',undefined,'block'),caption=el('label',label,'label'),select=el('select');select.name=name;select.id=idFor[name];select.hidden=true;select.setAttribute('aria-hidden','true');select.tabIndex=-1;caption.htmlFor='choice-'+name;
      for(const value of options){const option=el('option',value);option.value=value;select.append(option);}
      const button=el('button',options.length ? displayValue(name,options[0]) : 'Unavailable','video-choice');button.id='choice-'+name;button.type='button';button.dataset.choiceFor=name;button.setAttribute('aria-label',label+': '+(options[0] || 'Unavailable'));button.setAttribute('aria-haspopup','dialog');button.onclick=()=>choose(v,label,select,button);select.addEventListener('change',()=>{button.textContent=displayValue(name,select.value);button.setAttribute('aria-label',label+': '+select.value);select.dispatchEvent(new Event('input',{bubbles:true}));});block.append(caption,select,button);group.append(block);
    }v.form.append(group);
    const providerBlock=el('div',undefined,'block'),providerLabel=el('label','Video engine','label'),provider=el('select');provider.name='provider';provider.id='video-provider';providerLabel.htmlFor=provider.id;
    const primary=el('option','LTX · Primary');primary.value='ltx';v.backupOption=el('option','Magic Hour · MiniMax H3 backup');v.backupOption.value='magic-hour';v.backupOption.disabled=true;provider.append(primary,v.backupOption);
    providerBlock.append(providerLabel,provider);providerBlock.hidden=true;v.form.append(providerBlock);
    const resolution=v.form.elements.resolution;
    v.syncResolution=()=>{
      const low=resolution.querySelector('option[value="480p"]');
      const supported=(mode==='text' || mode==='image') && v.backupAvailable && !v.backupOption.disabled;
      if(supported && !low){
        const previous=resolution.value;
        resolution.prepend(new Option('480p','480p'));
        resolution.value=standardOnly || (mode==='text' && !v.primaryAvailable) ? '480p' : previous;
        if(resolution.value!==previous)resolution.dispatchEvent(new Event('change'));
      }else if(!supported && low){
        low.remove();
        const button=v.form.querySelector('[data-choice-for="resolution"]');
        button.textContent=resolution.value || 'Unavailable';
        button.setAttribute('aria-label','Resolution: '+resolution.value);
      }
    };
    resolution.addEventListener('change',()=>{
      if(resolution.value==='480p' && !v.pending && provider.value!=='magic-hour'){
        provider.value='magic-hour';
        v.updateProvider();
      }
    });
    v.updateProvider=()=>{
      const duration=v.form.elements.duration;
      const lengths=v.mode==='talking'?[6,8,10]:(v.videoDurations?.[provider.value]||[6,8,10]).filter(n=>[6,8,10,20,30].includes(n));
      const chosen=duration.value;
      if([...duration.options].map(o=>Number(o.value)).join(',')!==lengths.join(',')){
        duration.replaceChildren(...lengths.map(n=>new Option(String(n),String(n))));
        if(lengths.includes(Number(chosen)))duration.value=chosen;
        duration.dispatchEvent(new Event('change'));
      }
      const ratio=v.form.elements.ratio;const values=mode==='image'&&provider.value==='magic-hour'?['source']:['16:9','9:16','1:1'];const previous=ratio.value;ratio.replaceChildren();for(const value of values){const option=el('option',displayValue('ratio',value));option.value=value;ratio.append(option);}if(values.includes(previous))ratio.value=previous;const button=v.form.querySelector('[data-choice-for="ratio"]');button.textContent=displayValue('ratio',ratio.value);};
    provider.addEventListener('change',()=>{if(v.pending)return;v.updateProvider();v.quote=null;v.generate.disabled=true;v.generate.textContent='Review price before generating';say(v,'Review the updated price before generating.');});
    const soundBlock=el('div',undefined,'block'),soundLabel=el('label','Sound description (optional)','label'),sound=el('input');sound.name='sound';sound.id='video-sound';sound.className='field';sound.maxLength=500;sound.placeholder='e.g. birdsong, flowing water, soft wind';soundLabel.htmlFor=sound.id;soundBlock.append(soundLabel,sound,el('small','AI sound follows the scene and your description. Specific dialogue, music or voices are not guaranteed.','subtitle'));v.form.append(soundBlock);v.form.elements.audio.addEventListener('change',()=>{sound.disabled=v.form.elements.audio.value==='Silent';});
    if(mode==='talking'){
      v.form.elements.audio.value='AI scene sound';v.form.elements.audio.closest('.block').hidden=true;
      v.updateSpeechUI=()=>{const recorded=speechMode.value==='Upload voice recording';v.audioFile.hidden=!recorded;v.recordingLabel.hidden=!recorded;v.form.elements.duration.closest('.block').hidden=true;v.form.elements.sound.closest('.block').hidden=true;v.speechBox.hidden=recorded;};
      speechMode.addEventListener('change',()=>{v.audioAsset=null;v.approvedSpeech=null;v.quote=null;v.generate.disabled=true;v.updateSpeechUI();});v.updateSpeechUI();
    }
    v.form.addEventListener('input',()=>{if(!v.pending){v.quote=null;v.generate.disabled=true;v.generate.textContent='Review price before generating';}});
    v.message=el('p','Checking paid generation availability…','notice');v.message.id='video-message';v.message.setAttribute('role','status');v.message.setAttribute('aria-live','polite');
    v.review=el('button','Review price','btn');v.review.type='button';v.review.id='video-review';v.review.onclick=()=>review(v);
    v.generate=el('button','Generate video','btn gold');v.generate.type='button';v.generate.id='video-generate';v.generate.disabled=true;v.generate.onclick=()=>submit(v);
    const signin=el('button','Sign in / account','btn');signin.onclick=()=>window.neneOpenAuth?.();
    const check=el('button','Check account and availability','btn');check.onclick=()=>checkAccount(v);
    v.refresh=el('button','Check latest video','btn');v.refresh.disabled=true;v.refresh.hidden=true;v.refresh.onclick=()=>v.selected&&poll(v,v.selected,0);
    v.output=el('div');v.output.id='video-output';
    const library=el('button',mode==='talking'?'Track video in My Creations':'Go to My Creations','btn');
    v.library=library;library.hidden=mode!=='talking';
    library.type='button';library.onclick=()=>renderCreations('videos');
    root.append(v.form,el('p','Review your credit price before generating. AI scene sound is generated with the video when selected. Captions, separate music tracks and voice cloning are not included. Watermark-free export is not guaranteed; exact text, logos and visual consistency may need editing.','notice'),v.message,v.review,v.generate,signin,check,v.refresh,v.output,library);
    if(mode==='text'||mode==='image')window.neneAddCreationHelp?.(root,mode);
    if(v.voiceOnly){
      v.dialogueLabel.textContent='Your voice script';dialogue.placeholder='Write the words you want the AI voice to say…';
      v.speechHint.textContent='Voice generation uses paid credits. Review the cost before submitting, then listen to your saved track. No photo is needed for audio. Animation is optional and charged separately.';
      const details=el('details',undefined,'voice-animation');details.id='voice-animation';details.append(el('summary','Optional: animate a character with your voice'));v.animationDetails=details;
      const keep=new Set([v.dialogueLabel,dialogue,speechMode,ttsVoice,v.speechHint,v.speechBox]);
      for(const child of [...v.form.children])if(!keep.has(child))details.append(child);
      v.form.append(details);
      if (window.NENE_STANDARD_VIDEO_ONLY) {
        details.hidden = true;
        v.speechHint.textContent = 'Review the voice price, then listen to your track or use it with a saved 480p video.';
      }
      let afterForm=false;for(const child of [...root.children]){if(child===v.form){afterForm=true;continue;}if(afterForm&&child!==signin&&child!==check)details.append(child);}
    }
    if(v.voiceOnly)window.neneAddCreationHelp?.(root,'voice');
    document.getElementById('screen').replaceChildren(root);
    window.NENEStudioUI?.enhance({root,form:v.form,signin,check,refresh:v.refresh,review:v.review,generate:v.generate,getState:()=>v,settings:false,compactAccount:true,removeInfo:mode==='text'||mode==='image'});
    await checkAccount(v);
    if(v.voiceOnly&&options.savedVoice?.owner===v.owner&&v.owner&&UUID.test(options.savedVoice.job?.id))await pollSpeech(v,options.savedVoice.job,0);
  };
  const oldFeature=window.openFeature;
  window.openFeature=function(type,...args){return type==='voice'?window.neneOpenVideoStudio('talking',{voiceOnly:true}):oldFeature.call(this,type,...args);};
  window.addEventListener('nene-auth-changed',()=>{
    window.neneLoadFinishedVideos(document.getElementById('neneFinishedVideos'));
    const v=active;if(!v||!alive(v))return;
    if(v.libraryOnly){clearTimeout(v.speechTimer);void window.neneLoadSavedVoiceTracks(v.root);return;}
    document.querySelectorAll('.video-choice-overlay').forEach(e=>e.remove());clearTimeout(v.timer);v.library.hidden=v.mode!=='talking';v.owner=null;v.quote=null;v.pending=null;v.accepting=false;v.selected=null;v.output.replaceChildren();v.refresh.hidden=true;v.form.reset();v.backupAvailable=false;v.backupOption.disabled=true;v.form.elements.provider.options[0].disabled=false;v.syncResolution();v.updateProvider();v.updateSpeechUI?.();v.imageData=null;v.sourceImageId=null;v.audioData=null;v.audioAsset=null;v.approvedSpeech=null;v.speechQuote=null;v.speechSelected=null;clearTimeout(v.speechTimer);if(v.voiceOutput)v.voiceOutput.replaceChildren();if(v.voiceJobs)v.voiceJobs.replaceChildren();if(v.voiceGenerate)v.voiceGenerate.disabled=true;if(v.audioFile)v.audioFile.value='';if(v.preview){v.preview.removeAttribute('src');v.preview.style.display='none';}for(const button of v.form.querySelectorAll('[data-choice-for]'))button.textContent=displayValue(button.dataset.choiceFor,v.form.elements[button.dataset.choiceFor].value);lock(v,false);v.generate.disabled=true;
    say(v,'Account changed. Check your account and availability before continuing.');
  });
})();





