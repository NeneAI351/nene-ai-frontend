/* Prompt editing is independent from the local manual video editor. */
(() => {
  'use strict';
  const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
  async function api(owner,path,options={},timeout=30000){
    const token=await window.neneAuthGetAccessToken?.();
    let subject;try{subject=JSON.parse(atob(token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/'))).sub;}catch(_){}
    if(!token||owner!==subject||owner!==await window.neneAuthGetUserId?.())throw Error('Sign in to the same account before editing.');
    const base=new URL(window.NENE_DIRECTOR_CONFIG?.backendUrl||'');
    if(base.protocol!=='https:')throw Error('Secure video editing is unavailable.');
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),timeout);
    try{
      const resp=await fetch(new URL(path,base),{...options,cache:'no-store',signal:controller.signal,headers:{Authorization:'Bearer '+token,...options.headers}});
      const data=await resp.json().catch(()=>({}));
      if(owner!==await window.neneAuthGetUserId?.())throw Error('The account changed. Open AI Video Edit again.');
      if(!resp.ok){const e=Error(typeof data.detail==='string'?data.detail:'Video edit could not be confirmed.');e.status=resp.status;throw e;}
      return data;
    }finally{clearTimeout(timer);}
  }
  window.neneOpenAiVideoEdit=async()=>{
    const root=el('main',undefined,'nene-ai-video-edit'),header=el('div',undefined,'toolhead'),back=el('button','‹','back');
    back.type='button';back.setAttribute('aria-label','Back to Studio Edit');back.onclick=()=>window.neneOpenMediaEditing();
    const heading=el('div');heading.append(el('div','NENE AI · STUDIO EDIT','eyebrow'),el('h1','Edit video with AI'));header.append(back,heading);
    const status=el('p','Checking availability…','notice');status.setAttribute('role','status');
    root.append(header,status);
    window.setNav('create');document.getElementById('screen').replaceChildren(root);
    if(!await window.neneRequireAccount?.())return;
    const owner=await window.neneAuthGetUserId?.();if(!owner||!root.isConnected)return;
    const pendingKey='nene_ai_video_edit_pending:'+owner, jobsKey='nene_video_edit_jobs_v1:'+owner;
    let pending=null,selected=null,busy=false,price=null,previewURL=null,timer=null;
    const live=async()=>root.isConnected&&owner===await window.neneAuthGetUserId?.();
    try{pending=JSON.parse(localStorage.getItem(pendingKey)||'null');if(!pending?.key||!UUID.test(pending.body?.source_video_id))pending=null;}catch(_){pending=null;}
    const clean=()=>{if(previewURL){URL.revokeObjectURL(previewURL);previewURL=null;}clearTimeout(timer);};
    back.onclick=()=>{clean();window.neneOpenMediaEditing();};
    window.addEventListener('nene-auth-changed',async()=>{if(owner!==await window.neneAuthGetUserId?.()){clean();root.replaceChildren(el('p','Account changed. Open AI Video Edit again.'));}},{once:true});
    const say=(message,phase)=>{if(!root.isConnected)return;if(phase&&window.neneCreationStatus)window.neneCreationStatus(status,message,phase);else status.textContent=message;};
    try{
      const settings=await api(owner,'/api/ai-video-edit/options');
      if(!await live())return;
      if(!settings.available&&!pending){say('AI Video Edit is currently unavailable. Manual video editing still works.');return;}
      const form=el('section',undefined,'ai-edit-form');
      const fileLabel=el('label',undefined,'ai-edit-upload upload'),file=el('input');file.type='file';file.accept='video/mp4,.mp4';file.setAttribute('aria-label','Add a video');const fileName=el('strong','Add a video');const uploadIcon=el('span','＋','ai-edit-plus');uploadIcon.setAttribute('aria-hidden','true');fileLabel.append(uploadIcon,fileName,el('small','MP4 · up to 32 MB'),file);
      const preview=el('video');preview.controls=true;preview.playsInline=true;preview.preload='metadata';preview.hidden=true;preview.className='ai-edit-preview';
      const promptLabel=el('label',undefined,'ai-edit-field'),prompt=el('textarea');promptLabel.append(el('span','Describe what to change','label'));prompt.placeholder='Example: Change the red car to blue and keep the camera movement the same.';prompt.maxLength=2000;promptLabel.append(prompt);
      const lengthLabel=el('label',undefined,'ai-edit-field'),length=el('select');lengthLabel.append(el('span','Clip length','label'));
      for(const d of settings.durations||[pending?.body?.duration||6]){const opt=el('option',d+' seconds');opt.value=String(d);length.append(opt);}
      if([...length.options].some(o=>o.value==='6'))length.value='6';lengthLabel.append(length);
      const format=el('div',undefined,'ai-edit-field');format.append(el('span','Quality','label'),el('div','480p','field ai-edit-quality'));const details=el('div',undefined,'ai-edit-options');details.append(lengthLabel,format);
      const priceText=el('p','', 'ai-edit-price'),review=el('button','Review edit price','btn gold'),submit=el('button','Confirm & edit video','btn gold');
      review.type=submit.type='button';submit.hidden=!pending;
      const library=el('button','My Creations → Videos','ai-edit-library');library.type='button';library.onclick=async()=>{if(await live()){clean();window.renderCreations('videos');}};
      form.append(el('p','Upload a video and describe the changes you want.','subtitle'),fileLabel,preview,promptLabel,details,el('small','Edits the selected first seconds. Your original stays unchanged.','ai-edit-hint'),priceText,review,submit,library);
      root.insertBefore(form,status);
      const controls=()=>{for(const x of [file,length,prompt,review])x.disabled=busy||!!pending||!settings.available;submit.disabled=busy;review.hidden=!!pending||!!price;submit.hidden=!pending&&!price;submit.textContent=pending?'Resume the same edit':'Confirm '+price+' credits & edit video';};
      const reset=()=>{if(pending)return;price=null;priceText.textContent='';controls();};
      file.onchange=()=>{reset();if(previewURL)URL.revokeObjectURL(previewURL);previewURL=null;preview.removeAttribute('src');preview.hidden=true;
        const f=file.files?.[0];fileName.textContent=f?.name||'Add a video';if(!f)return;if(f.size<=0||f.size>settings.max_bytes){file.value='';fileName.textContent='Add a video';say('Choose an MP4 no larger than 32 MB.');return;}
        previewURL=URL.createObjectURL(f);preview.src=previewURL;preview.hidden=false;};
      preview.onloadedmetadata=()=>{if(Number.isFinite(preview.duration)&&preview.duration>=1&&Number(length.value)>preview.duration){length.value=String(Math.min(10,Math.floor(preview.duration)));reset();}};
      prompt.oninput=length.onchange=reset;
      function valid(){if(!file.files?.[0])throw Error('Choose a video first.');if(!prompt.value.trim())throw Error('Describe what you want to change.');if(!Number.isFinite(preview.duration)||preview.duration<Number(length.value)-.04)throw Error('Choose a video long enough for the selected duration.');}
      review.onclick=async()=>{try{valid();const amount=Number(settings.prices?.[length.value]);if(!Number.isInteger(amount)||amount<=0)throw Error('The current price is unavailable.');
        busy=true;controls();const wallet=await api(owner,'/api/wallet/paid');if(!await live())return;
        const available=Number(wallet.paid_available_credits);if(wallet.free_generation!==false||!Number.isFinite(available))throw Error('Could not confirm your credits.');
        if(available<amount)throw Error('This edit requires '+amount+' paid credits; you have '+available+'.');
        price=amount;priceText.textContent=amount+' credits for '+length.value+' seconds at 480p. No charge until you confirm; failed edits release reserved credits.';say('Price checked. Review and confirm when ready.');
      }catch(e){price=null;say(e.message);}finally{busy=false;controls();}};
      const remember=id=>{let jobs=[];try{jobs=JSON.parse(localStorage.getItem(jobsKey)||'[]');}catch(_){};jobs=[{id,title:'AI video edit'},...jobs.filter(x=>x.id!==id)].slice(0,20);localStorage.setItem(jobsKey,JSON.stringify(jobs));};
      async function check(id,attempt=0){if(!await live()||id!==selected)return;try{
        const {generation}=await api(owner,'/api/generations/'+id);if(!await live()||id!==selected)return;
        if(generation?.status==='succeeded'){if(window.neneCreationReady)window.neneCreationReady(status,'Done. Your edited video is saved in My Creations → Videos.','videos',owner);else say('Done. Your edited video is in My Creations → Videos.');window.neneRefreshPaidWallet?.();return;}
        if(['failed','cancelled','canceled'].includes(generation?.status)){say('The edit failed. Check your wallet for restored credits.');window.neneRefreshPaidWallet?.();return;}
        say(generation?.status==='submission_unknown'?'The edit is being verified. Do not submit again.':'Creating your edited video… follow the progress in My Creations → Videos.','editing');
        if(attempt<120)timer=setTimeout(()=>check(id,attempt+1),10000);
      }catch(e){say('Status could not be checked. Open My Creations to check your edit.');}}
      submit.onclick=async()=>{if(busy)return;busy=true;controls();try{
        if(!pending){valid();if(!price)throw Error('Review the current price first.');
          if(!window.confirm('Reserve '+price+' credits and securely send the selected clip to the AI editing engine?'))return;
          const body=new FormData();body.append('file',file.files[0]);body.append('duration',length.value);body.append('credit_limit',String(price));
          say('Uploading and preparing your video securely… no edit has been submitted.');
          const uploaded=await api(owner,'/api/ai-video-edit/source',{method:'POST',body},180000);
          if(!await live())return;
          if(uploaded.private!==true||!UUID.test(uploaded.source_video_id)||uploaded.duration!==Number(length.value))throw Error('Upload could not be confirmed. No edit was submitted.');
          pending={key:crypto.randomUUID(),body:{source_video_id:uploaded.source_video_id,prompt:prompt.value.trim(),duration:Number(length.value),credit_limit:price}};
          // Persist the same request before dispatch. If storage fails, never submit.
          try{localStorage.setItem(pendingKey,JSON.stringify(pending));}catch(e){pending=null;throw Error('Device storage unavailable; no edit was submitted.');}
        }
        say('Submitting your edited video…','queued');
        const result=await api(owner,'/api/ai-video-edit/generations',{method:'POST',headers:{'Content-Type':'application/json','Idempotency-Key':pending.key},body:JSON.stringify(pending.body)});
        if(!await live())return;if(!UUID.test(result.generation_id))throw Error('Submission unconfirmed. Resume the same edit.');
        remember(result.generation_id);localStorage.removeItem(pendingKey);pending=null;price=null;selected=result.generation_id;
        priceText.textContent='Review the price before starting another edit.';void check(selected);
      }catch(e){if(pending&&[400,402,403,404,422].includes(e.status)){localStorage.removeItem(pendingKey);pending=null;price=null;}say(e.message+(pending?' Resume the same edit instead of making a new one.':''));}
      finally{busy=false;controls();}};
      if(pending){prompt.value=pending.body.prompt;length.value=String(pending.body.duration);say('A submission was interrupted. Resume the same request; it cannot charge twice.');}
      else{reset();say('');}
      controls();
    }catch(e){say(e.message);}
  };
})();
