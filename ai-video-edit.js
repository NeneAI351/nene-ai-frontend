/* AI prompt video editing. Original films and assembled copies remain on the device. */
(()=>{
'use strict';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
const keyFor=owner=>'nene_video_edit_jobs_v1:'+owner;
const pendingFor=owner=>'nene_ai_video_edit_pending:'+owner;
const sourceKey=id=>'ai-section-original:'+id;
const fullKey=id=>'ai-section-full:'+id;
const same=async owner=>owner===await window.neneAuthGetUserId?.();
function readJobs(owner){try{return JSON.parse(localStorage.getItem(keyFor(owner))||'[]').filter(x=>UUID.test(x?.id));}catch(_){return [];}}
async function api(owner,path,options={},timeout=30000){
 const token=await window.neneAuthGetAccessToken?.();let subject;try{subject=JSON.parse(atob(token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/'))).sub;}catch(_){}
 if(!token||owner!==subject||!await same(owner))throw Error('Sign in to the same account before editing.');
 const base=new URL(window.NENE_DIRECTOR_CONFIG?.backendUrl||'');if(base.protocol!=='https:')throw Error('Secure video editing is unavailable.');
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),timeout);
 try{
  const resp=await fetch(new URL(path,base),{...options,cache:'no-store',signal:controller.signal,headers:{Authorization:'Bearer '+token,...options.headers}});
  const data=await resp.json().catch(()=>({}));if(!await same(owner))throw Error('The account changed. Open AI Video Edit again.');
  if(!resp.ok){const e=Error(typeof data.detail==='string'?data.detail:'Video edit could not be confirmed.');e.status=resp.status;throw e;}return data;
 }finally{clearTimeout(timer);}
}
async function getEditedClip(owner,id,signal){
 const media=await api(owner,'/api/generations/'+id+'/media-url');
 const url=new URL(media.url);if(url.protocol!=='https:'||url.username||url.password)throw Error('Secure edited clip unavailable.');
 const resp=await fetch(url.href,{cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal});
 if(!resp.ok)throw Error('Edited clip could not be loaded. Retry the full-video build for free.');
 const blob=await resp.blob();if(!blob.size||blob.size>64*1024*1024||!blob.type.startsWith('video/'))throw Error('Edited clip is not a valid video.');
 return blob;
}
async function downloadFull(owner,id,blob,status){
 if(!await same(owner)||!status.isConnected)return;
 const url=URL.createObjectURL(blob),filename='NENE-AI-full-edit-'+id+'.mp4';
 try{
  if(window.NENENormalDownload?.verifiedAndroid&&typeof window.neneSaveVerified==='function'){
   if(await window.NENENormalDownload.verifiedAndroid({owner,id,blob,url,filename,status,kind:'video',retention:false}))return;
  }
  if(typeof window.neneSave==='function'){if(!window.neneSave(url,filename))throw Error('Finish the other download and retry.');status.textContent='Choose where to save the full video.';return;}
  const link=el('a');link.href=url;link.download=filename;status.after(link);link.click();link.remove();status.textContent='Download started. Check your device downloads.';
 }finally{setTimeout(()=>URL.revokeObjectURL(url),60000);}
}
function fullCard(owner,root,job,item){
 const card=el('article',undefined,'block'),status=el('p','','subtitle');
 const previewButton=el('button','Preview full video','btn'),player=el('video');previewButton.type='button';player.controls=true;player.playsInline=true;player.preload='metadata';player.hidden=true;player.className='ai-edit-preview';
 let previewURL=null;previewButton.onclick=async()=>{if(!await same(owner)||!card.isConnected)return;if(previewURL){player.pause();player.removeAttribute('src');URL.revokeObjectURL(previewURL);previewURL=null;player.hidden=true;previewButton.textContent='Preview full video';return;}previewURL=URL.createObjectURL(item.blob);player.src=previewURL;player.hidden=false;previewButton.textContent='Close preview';};
 const cleanup=new MutationObserver(()=>{if(!card.isConnected){if(previewURL)URL.revokeObjectURL(previewURL);cleanup.disconnect();}});cleanup.observe(document.getElementById('screen'),{childList:true,subtree:true});
 const download=el('button','Download full edited video','btn gold');download.type='button';
 download.onclick=async()=>{if(download.disabled)return;download.disabled=true;try{await downloadFull(owner,job.id,item.blob,status);}catch(e){status.textContent=e.message;}finally{download.disabled=false;}};
 card.append(el('b','Full AI-edited video'),el('p',window.NENEAISection.formatTime(job.range.start)+'–'+window.NENEAISection.formatTime(job.range.end)+' edited · full video '+window.NENEAISection.formatTime(job.range.total),'subtitle'),previewButton,player,download,status);root.append(card);
}
window.neneLoadAiSectionFilms=async root=>{
 const owner=await window.neneAuthGetUserId?.();if(!owner||!root?.isConnected||!window.NENEEditorStore)return;
 const records=readJobs(owner).filter(x=>x.sourceId&&x.range);
 if(!records.length)return;
 const section=el('section',undefined,'block');section.append(el('h2','AI section edits'),el('p','Full films stay on this device. Cloud video results contain only the selected AI-edited section.','subtitle'));
 for(const job of records){if(!root.isConnected||!await same(owner))return;
  let full;try{full=await window.NENEEditorStore.get(owner,fullKey(job.id));}catch(_){}
  if(full?.blob?.size)fullCard(owner,section,job,full);
  else {const button=el('button','Resume full video · '+window.NENEAISection.formatTime(job.range.start)+'–'+window.NENEAISection.formatTime(job.range.end),'btn');button.type='button';button.onclick=()=>window.neneOpenAiVideoEdit({resume:job.id});section.append(button);}
 }if(root.isConnected&&await same(owner))root.append(section);
};
window.neneOpenAiVideoEdit=async(options={})=>{
 const root=el('main',undefined,'nene-ai-video-edit'),header=el('div',undefined,'toolhead'),back=el('button','‹','back');back.type='button';back.setAttribute('aria-label','Back to Studio Edit');
 const heading=el('div');heading.append(el('div','NENE AI · STUDIO EDIT','eyebrow'),el('h1','Edit video with AI'));header.append(back,heading);
 const status=el('div','Checking availability…','notice ai-edit-assistant');status.setAttribute('role','status');status.setAttribute('aria-live','polite');root.append(header,status);
 window.setNav('create');document.getElementById('screen').replaceChildren(root);if(!await window.neneRequireAccount?.())return;
 const owner=await window.neneAuthGetUserId?.();if(!owner||!root.isConnected)return;
 const section=window.NENEAISection;const live=async()=>root.isConnected&&await same(owner);
 let pending=null,selected=null,busy=false,price=null,previewURL=null,timer=null,processing=null;
 try{pending=JSON.parse(localStorage.getItem(pendingFor(owner))||'null');if(!pending?.key||!UUID.test(pending.body?.source_video_id))pending=null;}catch(_){pending=null;}
 const clean=()=>{if(previewURL){URL.revokeObjectURL(previewURL);previewURL=null;}clearTimeout(timer);processing?.abort();};
 back.onclick=()=>{clean();window.neneOpenMediaEditing();};
 const authChanged=async()=>{if(!await same(owner)){clean();window.removeEventListener('nene-auth-changed',authChanged);root.replaceChildren(el('p','Account changed. Open AI Video Edit again.'));}};
 window.addEventListener('nene-auth-changed',authChanged);
 const observer=new MutationObserver(()=>{if(!root.isConnected){clean();observer.disconnect();window.removeEventListener('nene-auth-changed',authChanged);}});observer.observe(document.getElementById('screen'),{childList:true});
 const say=(message,phase)=>{if(!root.isConnected)return;if(phase&&window.neneCreationStatus)window.neneCreationStatus(status,message,phase);else status.textContent=message;};
 const showGuide=()=>{if(root.isConnected)status.scrollIntoView?.({block:'center',behavior:'auto'});};
 const openSaved=async category=>{if(await live()){clean();window.renderCreations(category);}};
 const savedGuide=(message,category,recovery=false)=>{
  if(!root.isConnected)return;
  const guide=recovery?window.neneCreationRecovery:window.neneCreationReady;
  if(typeof guide==='function')guide(status,message,category,owner);
  else {say(message);const b=el('button',recovery?'Open saved section in My Creations':'Open in My Creations','btn gold');b.type='button';b.onclick=()=>openSaved(category);status.append(b);}
  if(!recovery){const link=status.querySelector('[data-creation-destination]');if(link)link.textContent='Open in My Creations';}
  showGuide();
 };
 try{
  const settings=await api(owner,'/api/ai-video-edit/options');if(!await live())return;
  if(!settings.available&&!pending&&!options.resume){say('AI Video Edit is currently unavailable. Manual video editing still works.');return;}
  const form=el('section',undefined,'ai-edit-form'),fileLabel=el('label',undefined,'ai-edit-upload upload'),file=el('input');file.type='file';file.accept='video/mp4,.mp4';file.setAttribute('aria-label','Add a video');
  const fileName=el('strong','Add a video'),plus=el('span','＋','ai-edit-plus');plus.setAttribute('aria-hidden','true');fileLabel.append(plus,fileName,el('small','MP4 · up to 5 minutes / 160 MB'),file);
  const preview=el('video');preview.controls=true;preview.playsInline=true;preview.preload='metadata';preview.hidden=true;preview.className='ai-edit-preview';
  const promptLabel=el('label',undefined,'ai-edit-field'),prompt=el('textarea');promptLabel.append(el('span','Describe what to change','label'),prompt);prompt.placeholder='Example: Change the red car to blue and keep the camera movement the same.';prompt.maxLength=2000;
  const field=(label,value)=>{const wrap=el('label',undefined,'ai-edit-field'),input=el('input');input.className='field';input.type='text';input.inputMode='text';input.placeholder='mm:ss';input.value=value;input.setAttribute('aria-label',label);wrap.append(el('span',label,'label'),input);return {wrap,input};};
  const start=field('Start time','00:00'),end=field('End time','00:06'),details=el('div',undefined,'ai-edit-options');details.append(start.wrap,end.wrap);
  const setStart=el('button','Use current time','ai-edit-set-time'),setEnd=el('button','Use current time','ai-edit-set-time');setStart.type=setEnd.type='button';setStart.hidden=setEnd.hidden=true;start.wrap.append(setStart);end.wrap.append(setEnd);
  const editInfo=el('small','Select 1–10 seconds to edit · 480p AI output','ai-edit-hint');
  const editBalance=el('p','Checking AI Video Edit credits…','ai-edit-price');editBalance.setAttribute('aria-live','polite');
  const priceText=el('p','', 'ai-edit-price'),review=el('button','Review edit price','btn gold'),submit=el('button','Confirm & edit video','btn gold');review.type=submit.type='button';submit.hidden=!pending;
  const library=el('div',undefined,'ai-edit-library-links');
   const libraryButton=(label,category)=>{const b=el('button',label,'ai-edit-library');b.type='button';b.onclick=()=>openSaved(category);return b;};
   library.append(libraryButton('My Creations → Videos','videos'),libraryButton('My Creations → Video edits','edits'));
  const results=el('div',undefined,'ai-edit-results'),cancel=el('button','Stop local processing','btn');cancel.type='button';cancel.hidden=true;cancel.onclick=()=>processing?.abort();
  form.append(el('p','Upload a video, select the section and describe your changes.','subtitle'),editBalance,fileLabel,preview,details,editInfo,promptLabel,el('small','AI edits can vary. Preview the result before downloading.','ai-edit-hint'),priceText,review,submit,cancel,library,results);root.insertBefore(form,status);form.insertBefore(status,library);
  window.NENEPromptAssist?.mount(prompt,{kind:'edit',canEdit:()=>!busy&&!pending});
  let reviewedRange=null,balanceVersion=0;
  async function readEditBalance(){const version=++balanceVersion;try{const wallet=await api(owner,'/api/wallet/paid');if(!await live())throw Error('The account changed. Open AI Video Edit again.');const available=Number(wallet.ai_video_edit_available_credits??wallet.paid_available_credits);if(wallet.free_generation!==false||!Number.isFinite(available)||available<0)throw Error('Could not confirm your credits.');if(version===balanceVersion)editBalance.textContent='AI Video Edit credits: '+available.toLocaleString();return available;}catch(e){if(version===balanceVersion&&await live())editBalance.textContent='Editing credits unavailable. Review edit price to retry.';throw e;}}
  const refreshEditBalance=()=>readEditBalance().catch(()=>{});
  const controls=()=>{for(const x of [file,start.input,end.input,prompt,review,setStart,setEnd])x.disabled=busy||!!pending||!settings.available;submit.disabled=busy;review.hidden=!!pending||!!price;submit.hidden=!pending&&!price;submit.textContent=pending?'Resume the same edit':'Confirm '+price+' credits & edit video';cancel.hidden=!processing;};
  const reset=()=>{if(pending)return;price=null;reviewedRange=null;priceText.textContent='';controls();};
  function valid(){if(!file.files?.[0])throw Error('Choose a video first.');if(!prompt.value.trim())throw Error('Describe what you want to change.');if(!section)throw Error('Local video tools are unavailable. Refresh NENE AI.');return section.validateRange(start.input.value,end.input.value,preview.duration);}
  function rangeChanged(){reset();try{const r=section.validateRange(start.input.value,end.input.value,preview.duration);editInfo.textContent=r.duration+' seconds selected · 480p AI edit. The rest stays on your device.';preview.currentTime=r.start;if(r.start>0||r.total-r.end>.04)void section.preload?.().catch(()=>{});}catch(_){editInfo.textContent='Select 1–10 seconds within your video · 480p AI output';}}
  file.onchange=()=>{reset();if(previewURL)URL.revokeObjectURL(previewURL);previewURL=null;preview.removeAttribute('src');preview.hidden=true;setStart.hidden=setEnd.hidden=true;const f=file.files?.[0];fileName.textContent=f?.name||'Add a video';if(!f)return;
   if(f.size<=0||f.size>(section?.maxBytes||32*1024*1024)){file.value='';fileName.textContent='Add a video';say('Choose an MP4 no larger than 160 MB.');return;}previewURL=URL.createObjectURL(f);preview.src=previewURL;preview.hidden=false;};
  preview.onloadedmetadata=()=>{if(!section)return;setStart.hidden=setEnd.hidden=false;start.input.value='00:00';if(Number.isFinite(preview.duration)&&preview.duration>=1)end.input.value=section.formatTime(Math.min(6,Math.floor(preview.duration)));rangeChanged();};
  prompt.oninput=reset;start.input.onchange=end.input.onchange=rangeChanged;
  setStart.onclick=()=>{if(!Number.isFinite(preview.duration))return;const position=Math.min(Math.max(0,Math.floor(preview.currentTime)),Math.floor(preview.duration)-1);start.input.value=section.formatTime(position);end.input.value=section.formatTime(Math.min(Math.floor(preview.duration),position+6));rangeChanged();};
  setEnd.onclick=()=>{if(!Number.isFinite(preview.duration))return;end.input.value=section.formatTime(Math.floor(preview.currentTime));rangeChanged();};
  review.onclick=async()=>{try{const range=valid(),amount=Number(settings.prices?.[range.duration]);if(!Number.isInteger(amount)||amount<=0)throw Error('The current price is unavailable.');
   busy=true;controls();const available=await readEditBalance();if(!await live())return;
   if(available<amount)throw Error('This edit requires '+amount+' eligible credits; you have '+available+'.');price=amount;reviewedRange=range;priceText.textContent=amount+' credits for '+range.duration+' selected seconds. No extra charge to rebuild the full video.';say('Price checked. Review and confirm when ready.');
  }catch(e){price=null;reviewedRange=null;say(e.message);}finally{busy=false;controls();}};
  const remember=(id,sourceId,range)=>{const job={id,title:'AI video edit',...(sourceId?{sourceId,range}:{})};localStorage.setItem(keyFor(owner),JSON.stringify([job,...readJobs(owner).filter(x=>x.id!==id)].slice(0,20)));return job;};
  async function buildFull(job){
   if(busy||!await live())return;busy=true;processing=new AbortController();controls();results.replaceChildren();
   try{
    let saved=await window.NENEEditorStore.get(owner,fullKey(job.id));
    if(!saved?.blob?.size){
     const draft=await window.NENEEditorStore.get(owner,sourceKey(job.sourceId));
     if(!draft?.original?.size)throw Error('The original video is no longer saved on this device. Your edited section is still in My Creations → Videos.');
     say('Loading your edited section…','editing');
     const edited=await getEditedClip(owner,job.id,processing.signal);if(!await live())return;
     const blob=await section.replace(draft.original,edited,job.range,draft.width,draft.height,{signal:processing.signal,onStage:message=>say(message,'editing')});
     if(!await live()||processing.signal.aborted)return;
     saved=await window.NENEEditorStore.put(owner,fullKey(job.id),{blob,range:job.range});
     await window.NENEEditorStore.remove(owner,sourceKey(job.sourceId)); // only the temporary device copy; user's original file is unchanged
    }
    if(!await live())return;
    fullCard(owner,results,job,saved);
    savedGuide('Full video saved on this device.','edits');
   }catch(e){if(!await live())return;savedGuide(e.message+' Your AI-edited section is saved in My Creations → Videos. Retry the full video for free on this device.','videos',true);const b=el('button','Retry full video for free','btn gold');b.type='button';b.onclick=()=>buildFull(job);results.append(b);}
   finally{processing=null;busy=false;controls();}
  }
  async function check(job,attempt=0){if(!await live()||job.id!==selected)return;try{
   const {generation}=await api(owner,'/api/generations/'+job.id);if(!await live()||job.id!==selected)return;
   if(generation?.status==='succeeded'){
    Promise.resolve(window.neneRefreshPaidWallet?.()).catch(()=>{});void refreshEditBalance();
    if(job.sourceId){const b=el('button','Build full edited video · free','btn gold');b.type='button';b.onclick=()=>buildFull(job);results.replaceChildren(b);say('AI section ready. Replacing just that part in the full film…','editing');if(!busy)void buildFull(job);return;}
    savedGuide('Saved in My Creations.','videos');return;
   }
   if(['failed','cancelled','canceled'].includes(generation?.status)){say('The edit failed. Check your wallet for restored credits.');Promise.resolve(window.neneRefreshPaidWallet?.()).catch(()=>{});void refreshEditBalance();return;}
   say(generation?.status==='submission_unknown'?'The edit is being verified. Do not submit again.':'Creating your edited section… follow the progress in My Creations.','editing');
   if(attempt<120)timer=setTimeout(()=>check(job,attempt+1),10000);
  }catch(e){say('Status could not be checked. Open My Creations to check your edit.');}}
  submit.onclick=async()=>{if(busy)return;busy=true;controls();let newSource=null;try{
   if(!pending){
    const range=valid();if(!price||JSON.stringify(range)!==JSON.stringify(reviewedRange))throw Error('Review the current price first.');
    if(!window.confirm('Reserve '+price+' credits and securely send only the selected clip to the AI editing engine?'))return;
    const original=file.files[0],partial=range.start>0||range.total-range.end>.04;
    let clip=original,sourceId=null;
    if(partial){
     if(!window.NENEEditorStore)throw Error('Device storage is unavailable. No edit was submitted.');
     sourceId=crypto.randomUUID();newSource=sourceId;
     await window.NENEEditorStore.put(owner,sourceKey(sourceId),{original,range,width:preview.videoWidth,height:preview.videoHeight});
     if(!await live())return;processing=new AbortController();controls();
     clip=await section.extract(original,range,{signal:processing.signal,onStage:message=>say(message,'editing')});if(!await live()||processing.signal.aborted)return;
     processing=null;controls();
    }
    const body=new FormData();body.append('file',clip,'selected-section.mp4');body.append('duration',String(range.duration));body.append('credit_limit',String(price));
    say('Uploading only the selected section securely… no edit has been submitted.','editing');showGuide();
    const uploaded=await api(owner,'/api/ai-video-edit/source',{method:'POST',body},180000);if(!await live())return;
    if(uploaded.private!==true||!UUID.test(uploaded.source_video_id)||uploaded.duration!==range.duration)throw Error('Upload could not be confirmed. No edit was submitted.');
    pending={key:crypto.randomUUID(),body:{source_video_id:uploaded.source_video_id,prompt:prompt.value.trim(),duration:range.duration,credit_limit:price},sourceId,range};
    try{localStorage.setItem(pendingFor(owner),JSON.stringify(pending));}catch(e){pending=null;throw Error('Device storage unavailable; no edit was submitted.');}
   }
   say('Submitting your selected section…','queued');showGuide();const result=await api(owner,'/api/ai-video-edit/generations',{method:'POST',headers:{'Content-Type':'application/json','Idempotency-Key':pending.key},body:JSON.stringify(pending.body)});
   if(!await live())return;if(!UUID.test(result.generation_id))throw Error('Submission unconfirmed. Resume the same edit.');
   const job=remember(result.generation_id,pending.sourceId,pending.range);localStorage.removeItem(pendingFor(owner));pending=null;newSource=null;price=null;reviewedRange=null;selected=result.generation_id;
   priceText.textContent='Review the price before starting another edit.';busy=false;processing=null;controls();void refreshEditBalance();void check(job);
  }catch(e){if(pending&&[400,402,403,404,422].includes(e.status)){localStorage.removeItem(pendingFor(owner));newSource=pending.sourceId;pending=null;price=null;}say(e.message+(pending?' Resume the same edit instead of making a new one.':''));}
  finally{if(newSource&&!pending)try{await window.NENEEditorStore?.remove(owner,sourceKey(newSource));}catch(_){};processing=null;busy=false;controls();}};
  if(pending){prompt.value=pending.body.prompt;start.input.value=section.formatTime(pending.range?.start||0);end.input.value=section.formatTime(pending.range?.end||pending.body.duration);say('A submission was interrupted. Resume the same request; it cannot charge twice.');}
  else{reset();say('After editing, I’ll show you where your video is saved. Whole edits are in Videos; full rebuilt films are in Video edits on this device.','help');if(options.resume){const job=readJobs(owner).find(x=>x.id===options.resume);if(job){selected=job.id;void check(job);}}}
  controls();void refreshEditBalance();
 }catch(e){say(e.message);}
};
})();
