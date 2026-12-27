/* Enhance the controls already owned by each tool. File validation, upload,
   quotes and submissions remain with the original forms. */
(()=>{
 'use strict';
 const make=(tag,cls,text)=>{
  const el=document.createElement(tag);
  if(cls)el.className=cls;
  if(text!=null)el.textContent=text;
  if(tag==='button')el.type='button';
  return el;
 };
 const screen=document.getElementById('screen');
 const modal=document.getElementById('modalbox');
 const wired=new WeakSet();
 window.addEventListener('nene-auth-changed',()=>{
  document.querySelectorAll('dialog.source-sheet,dialog.clip-review').forEach(d=>d.close());
 });
 const sendChange=input=>{
  input.dispatchEvent(new Event('input',{bubbles:true}));
  input.dispatchEvent(new Event('change',{bubbles:true}));
 };
 const symbol=pos=>{
  const art=make('span','work-icon');
  art.setAttribute('aria-hidden','true');
  art.style.backgroundPosition=(pos%4*100/3)+'% '+(Math.floor(pos/4)*100/3)+'%';
  return art;
 };
 function offerSource(video,choose){
  const sheet=make('dialog','source-sheet');
  sheet.setAttribute('aria-label',video?'Add a video':'Add a photo');
  const gallery=make('button',null,'Choose from Gallery');
  const camera=make('button',null,video?'Record Video':'Take a Photo');
  const cancel=make('button','dismiss','Cancel');
  gallery.prepend(symbol(1));camera.prepend(video?symbol(3):make('span','work-camera'));
  sheet.append(gallery,camera,cancel);
  document.body.append(sheet);
  const close=()=>{sheet.close();sheet.remove();};
  gallery.onclick=()=>{close();choose(false);};
  camera.onclick=()=>{close();choose(true);};
  cancel.onclick=close;
  sheet.onclose=()=>sheet.remove();
  sheet.onclick=e=>{if(e.target===sheet&&e.clientY<sheet.getBoundingClientRect().top)close();};
  sheet.showModal();
 }
 function upload(input){
  if(wired.has(input)||!window.HTMLDialogElement?.prototype.showModal)return;
  const video=input.accept.startsWith('video/');
  const multi=!video&&input.multiple;
  const character=input.name==='reference';
  const profile=input.name==='photo';
  const source=input.id==='video-source';
  if(!video&&!multi&&!character&&!profile&&!source)return;
  let transfer=false;
  try{transfer=!!new DataTransfer().items;}catch(_){}
  const label=input.closest('label');
  const anchor=label||input;
  const preview=source?input.parentElement.querySelector('img[alt="Your source image"]'):
   multi?input.closest('main').querySelector('img[alt="Original photo"]'):
   character?document.getElementById('characterReferencePreview'):make('img');
  if(!video&&!preview)return;
  wired.add(input);
  const box=make('div','media-well');
  const pick=make('button','media-empty');
  pick.append(symbol(video?3:1),make('b',null,video?'Add a video':'Add a photo'));
  if(!profile&&!video)pick.append(make('small',null,'JPG, PNG or WebP · '+(character?'20':'7')+' MB'+(multi?' each · Up to 6 photos':'')));
  const actions=make('div','media-controls');
  const replace=make('button',null,'Replace');
  const remove=make('button',null,'Remove');
  const more=make('button',null,'+ Add more');
  const feedback=make('small','media-feedback');
  feedback.setAttribute('role','status');
  anchor.after(box);
  if(label)label.hidden=true;
  input.classList.add('native-media');
  if(source){
   const hint=box.nextElementSibling;
   if(hint?.classList.contains('subtitle'))hint.textContent='Uploaded privately when you submit.';
   input.previousElementSibling.hidden=true;
  }
  const oldClear=character&&document.getElementById('clearCharacterReference');
  if(oldClear)oldClear.hidden=true;
  if(profile){preview.hidden=true;preview.alt='Selected profile photo';}
  box.append(pick);
  if(!video)box.append(preview);
  actions.append(replace,remove);
  if(multi&&transfer)actions.append(more);
  box.append(actions,feedback);
  const refresh=()=>{
   const has=!video&&(!!input.files.length||(character&&!!preview.getAttribute('src')));
   pick.hidden=has;
   actions.hidden=!has;
   more.hidden=input.files.length>=6;
   for(const btn of [pick,replace,remove,more])btn.disabled=input.disabled;
   if(has&&!profile&&(preview.hidden||preview.style.display==='none'))feedback.textContent=input.files[0]?.name||'';
   else feedback.textContent='';
  };
  const watcher=new MutationObserver(refresh);
  watcher.observe(input,{attributes:true,attributeFilter:['disabled']});
  if(!video)watcher.observe(preview,{attributes:true,attributeFilter:['hidden','style','src']});
  const clear=()=>{
   if(input.disabled)return;
   if(oldClear)oldClear.click();
   else {input.value='';sendChange(input);}
   refresh();
  };
  remove.onclick=clear;
  input.addEventListener('change',()=>{
   if(profile){
    const file=input.files[0];
    preview.hidden=true;preview.removeAttribute('src');
    if(file){
     const reader=new FileReader();
     reader.onload=()=>{if(input.files[0]===file){preview.src=reader.result;preview.hidden=false;}};
     reader.readAsDataURL(file);
    }
   }
   refresh();
  });
  input.form?.addEventListener('reset',()=>queueMicrotask(refresh));
  input.addEventListener('invalid',e=>{if(input.validity.valueMissing){e.preventDefault();pick.focus();feedback.textContent='Add a photo to continue.';}});
  function commit(files){
   if(!input.isConnected||input.disabled)return;
   const list=new DataTransfer();
   for(const f of files)list.items.add(f);
   input.files=list.files;
   sendChange(input);
  }
  function select(append=false){
   if(input.disabled)return;
   offerSource(video,camera=>{
    if(!input.isConnected||input.disabled)return;
    const picker=transfer?make('input'):input;
    if(transfer){
     picker.hidden=true;
     document.body.append(picker);
     picker.addEventListener('change',()=>picker.remove(),{once:true});
     picker.addEventListener('cancel',()=>picker.remove(),{once:true});
    }
    picker.type='file';
    const accept=input.accept,multiple=input.multiple;
    picker.accept=camera?(video?'video/*':'image/*'):accept;
    picker.multiple=!camera&&multiple;
    if(camera)picker.setAttribute('capture','environment');
    else picker.removeAttribute('capture');
    if(!transfer){
     const restore=()=>{picker.accept=accept;picker.multiple=multiple;picker.removeAttribute('capture');};
     picker.addEventListener('change',restore,{once:true});
     picker.addEventListener('cancel',restore,{once:true});
    }else picker.onchange=()=>{
     if(!input.isConnected||input.disabled||!picker.files.length)return;
     const files=[...(append?input.files:[]),...picker.files];
     if(multi&&files.length>6){feedback.textContent='Choose up to six photos in total.';return;}
     if(video)reviewClips(files,commit,()=>select());
     else commit(files);
    };
    picker.click();
   });
  }
  pick.onclick=replace.onclick=()=>select();
  more.onclick=()=>select(true);
  refresh();
 }
 function reviewClips(files,commit,replace){
  const view=make('dialog','clip-review');
  const player=make('video');
  player.controls=true;player.playsInline=true;player.preload='metadata';
  const tools=make('div','media-controls');
  const prev=make('button',null,'Previous'),next=make('button',null,'Next'),remove=make('button',null,'Remove');
  const confirm=make('button','btn gold','Add to timeline'),cancel=make('button','btn','Cancel');
  const heading=make('h2');
  const again=make('button','btn','Replace selection');
  again.onclick=()=>{view.close();replace();};
  let index=0,url;
  const release=()=>{player.pause();if(url)URL.revokeObjectURL(url);};
  const draw=()=>{
   release();
   if(!files.length){view.close();return;}
   index=Math.min(index,files.length-1);
   heading.textContent='Clip '+(index+1)+' of '+files.length;
   player.src=url=URL.createObjectURL(files[index]);
   prev.disabled=index===0;next.disabled=index===files.length-1;
  };
  prev.onclick=()=>{index--;draw();};next.onclick=()=>{index++;draw();};
  remove.onclick=()=>{files.splice(index,1);draw();};
  confirm.onclick=()=>{view.close();commit(files);};
  cancel.onclick=()=>view.close();
  view.onclose=()=>{release();view.remove();};
  tools.append(prev,remove,next);view.append(heading,player,tools,confirm,again,cancel);
  document.body.append(view);draw();view.showModal();
 }
 // Keep native select values authoritative, including changes from restored drafts.
 function choices(select,kind){
  if(!select||wired.has(select))return;
  const trigger=select.form?.querySelector('[data-choice-for="'+select.name+'"]');
  const anchor=trigger||select;
  if(!select.options.length)return;
  wired.add(select);
  const list=make('div','work-choices '+kind);
  list.setAttribute('role','group');
  list.setAttribute('aria-label',({style:'Visual style',ratio:'Aspect ratio',duration:'Duration',goal:'Production goal',voice:'Choose a voice',scenes:'Number of scenes'})[kind]);
  const options=[...select.options].filter(opt=>opt.value);
  if(!options.length)return;
  (anchor.closest('label')||anchor).after(list);
  anchor.classList.add('work-native-choice');
  if(kind==='scenes')options.sort((a,b)=>Number(a.value)-Number(b.value));
  const buttons=options.map(opt=>{
   const label=kind==='duration'?opt.value+'s':kind==='ratio'&&opt.value!=='source'?opt.value:opt.textContent;
   const button=make('button',null,label);
   if(kind==='voice')button.prepend(symbol(5));
   if(kind==='style'||kind==='goal'){
    const art=make('span','work-cover');
    const images={'Cinematic':'lagos','Photorealistic':'smile','Animated':'cub','3D':'amber','Documentary':'studio-camera','Minimalist':'day','Luxury':'amber','Product showcase':'neon','Story film':'lagos','Business ad':'amber','Educational video':'studio-camera','Social video':'smile'};
    const cover=images[opt.value]||'studio-camera';
    art.style.backgroundImage='url("./'+cover+'.webp")';
    button.prepend(art);
   }
   if(kind==='ratio'&&opt.value!=='source'){
    const shape=make('span','work-frame');
    shape.dataset.ratio=opt.value;
    button.prepend(shape);
   }
   button.onclick=()=>{
    if(select.disabled||trigger?.disabled||opt.disabled||!opt.isConnected||select.value===opt.value)return;
    select.value=opt.value;
    if(trigger)trigger.textContent=opt.textContent;
    sendChange(select);
    sync();
   };
   list.append(button);
   return button;
  });
  const sync=()=>{
   if(!select.isConnected)return;
   if(options.some(o=>!o.isConnected)||select.options.length!==options.length+(kind==='voice'?1:0)){
    observer.disconnect();
    select.removeEventListener('change',sync);
    select.form?.removeEventListener('reset',reset);
    select.form?.removeEventListener('change',sync);
    list.remove();anchor.classList.remove('work-native-choice');wired.delete(select);
    choices(select,kind);
    return;
   }
   list.hidden=anchor.hidden;
   buttons.forEach((button,i)=>{
    button.disabled=select.disabled||!!trigger?.disabled||options[i].disabled;
    button.setAttribute('aria-pressed',String(select.value===options[i].value));
   });
  };
  const observer=new MutationObserver(sync);
  observer.observe(select,{childList:true,attributes:true,attributeFilter:['disabled','hidden']});
  if(trigger)observer.observe(trigger,{childList:true,attributes:true,attributeFilter:['disabled','hidden']});
  const reset=()=>queueMicrotask(sync);
  select.addEventListener('change',sync);
  select.form?.addEventListener('change',sync);
  select.form?.addEventListener('reset',reset);
  sync();
 }
 function videoOptions(main){
  const grid=main.querySelector('.video-options');
  if(!grid||grid.closest('[hidden]'))return;
  for(const kind of ['style','duration','ratio']){
   const select=grid.querySelector('select[name='+kind+']');
   if(select){
    select.closest('.block').classList.add('work-wide');
    choices(select,kind);
   }
  }
  const advanced=make('details','work-advanced');
  advanced.append(make('summary',null,'Advanced settings'));
  const inner=make('div','work-grid');
  for(const name of ['shot','camera','lighting','motion']){
   const block=grid.querySelector('select[name='+name+']')?.closest('.block');
   if(block)inner.append(block);
  }
  advanced.append(inner);
  grid.after(advanced);
  const prompt=main.querySelector('#prompt')?.closest('.block');
  const enhance=prompt?.querySelector('button');
  if(enhance){
   prompt.classList.add('work-brief');
   enhance.textContent='✦ Enhance';
   enhance.setAttribute('aria-label','Enhance my prompt');
   const field=make('div','work-input');
   const area=prompt.querySelector('textarea');
   area.before(field);field.append(area,enhance);
  }
 }
 const titles=['Text → Video','Image → Video','Story to Video','AI Director','Talking Character','AI Voice','AI Photo Editor','Video or Picture Editing','Character Studio','AI Script Writer','Social Content','AI Advertisement','AI Video Editor','Translate subtitles','Lip-sync'];
 function workspace(main){
  if(!main||wired.has(main)||main.matches('.creative-home,.creative-library,.tool-directory,.profile-page'))return;
  const h=main.querySelector('h1');
  if(!h||!titles.includes(h.textContent.trim()))return;
  wired.add(main);
  main.classList.add('work-room');
  if(h.textContent==='Video or Picture Editing'){
   h.textContent='Studio Edit';
   main.classList.add('work-picker');
   main.querySelectorAll(':scope > button').forEach((b,i)=>b.prepend(symbol(i?1:13)));
  }
  if(['Text → Video','Image → Video'].includes(h.textContent)){
   h.textContent=h.textContent.replace('→','to');
   videoOptions(main);
  }
  for(const prefix of ['social','ad']){
   for(const kind of ['style','duration','ratio'])choices(main.querySelector('#'+prefix+'-'+kind),kind);
  }
  if(h.textContent==='AI Script Writer'){
   for(const [name,kind] of [['goal','goal'],['scenes','scenes'],['seconds','duration'],['ratio','ratio']])choices(main.querySelector('select[name='+name+']'),kind);
  }
  if(main.querySelector('#directorIdea')){
   choices(main.querySelector('#directorGoal'),'goal');
   choices(main.querySelector('#directorScenes'),'scenes');
   choices(main.querySelector('#directorDuration'),'duration');
   choices(main.querySelector('#directorRatio'),'ratio');
  }
  if(main.querySelector('#storyScenes')){
   choices(main.querySelector('#neneDuration'),'duration');
   const duration=main.querySelector('#neneDuration');
   if(duration?.nextElementSibling?.classList.contains('work-choices'))duration.before(make('strong','per-scene','Duration per scene'));
  }
  for(const selector of ['#video-review','#social-review','#ad-review','#voice-review']){
   const review=main.querySelector(selector);
   if(review&&['Review price','Review voice price'].includes(review.textContent))review.textContent='Review credit cost';
  }
  const voice=main.querySelector('select[name=ttsVoice]');
  if(voice&&main.querySelector('[data-choice-for=ttsVoice]')){
   const trigger=main.querySelector('[data-choice-for=ttsVoice]');
   trigger.before(make('h3','voice-title','Choose a voice'));
   choices(voice,'voice');
  }
 }
 function scan(node){
  if(node.nodeType!==1)return;
  workspace(node.closest('main')||node.querySelector('main'));
  const fields=node.matches('input[type=file]')?[node]:node.querySelectorAll('input[type=file]');
  fields.forEach(input=>{
   if(!input.closest('.work-room,#profileForm'))return;
   if(/^(image|video)\//.test(input.accept))upload(input);
   else if(input.accept.includes('srt')&&!input.closest('label')&&!wired.has(input)){
    wired.add(input);
    const group=make('label','file-tile','Import subtitles (.srt)');
    group.prepend(symbol(11));input.before(group);group.append(input);
   }else if(input.closest('label')&&!wired.has(input)){
    wired.add(input);
    const parent=input.closest('label');
    parent.classList.add('file-tile');
    parent.prepend(symbol(input.accept.includes('srt')?11:10));
   }
  });
  const brand=modal?.contains(node)&&modal.querySelector('#profileForm input[name=name]');
  if(brand)brand.closest('#modalbox')?.classList.add('work-brand');
 }
 const observer=new MutationObserver(records=>{
  for(const r of records){
   if(r.target===modal)modal.classList.remove('work-brand');
   for(const node of r.addedNodes)scan(node);
  }
 });
 for(const root of [screen,modal])if(root){observer.observe(root,{childList:true,subtree:true});scan(root);}
})();
