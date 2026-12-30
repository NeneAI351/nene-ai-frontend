/* A presentation-only enhancement. The studio owns the job and its status text. */
(()=>{
  const captions={
    help:'Your NENE AI assistant',
    recovery:'Your saved result is safe',
    queued:'In the queue',
    video:'Bringing your idea to life…',
    photo:'Working on your picture…',
    story:'Bringing your story to life…',
    combining:'One last touch…',
    plan:'Planning your scenes…',
    voice:'Creating your voice…',
    writing:'Writing your script…',
    editing:'Preparing your edit…',
    character:'Saving your character…',
    translation:'Translating your words…',
    done:'Your creation is ready!'
  };
  function portrait(alt='Nene, your AI assistant',cls=''){
    const picture=document.createElement('picture'),img=document.createElement('img');
    if(cls)picture.className=cls;
    img.alt=alt;img.decoding='async';
    if(!navigator.connection?.saveData){
      const motion=document.createElement('source');
      motion.media='(prefers-reduced-motion: no-preference)';
      motion.srcset='./nene-guide-wink.webp?v=1';
      picture.append(motion);
      img.addEventListener('error',()=>motion.remove(),{once:true});
    }
    img.src='./nene-still.webp';picture.append(img);return picture;
  }
  // Also used by the private feedback screen; never touches account state.
  window.neneAssistantPortrait=portrait;
  const header=document.getElementById('neneAssistantHeader');
  if(header){
    const image=portrait('');
    image.querySelector('img').id='avatar';image.querySelector('img').className='avatar';
    header.replaceChildren(image);
    header.onclick=()=>{if(window.neneFeedback?.openAssistant)window.neneFeedback.openAssistant();else window.toast?.('Feedback is unavailable. Please use Profile → Help & support.');};
  }
  window.neneCreationStatus=(box,text,phase)=>{
    if(!captions[phase]||!box.isConnected){box.textContent=text;return;}
    const previous=box.firstElementChild;
    if(previous?.classList.contains('creation-guide')&&previous.dataset.phase===phase&&previous.nextElementSibling){
      const detail=previous.nextElementSibling;
      if(detail.textContent!==text)detail.textContent=text;
      return;
    }
    const guide=document.createElement('span');
    guide.className='creation-guide';
    guide.dataset.phase=phase;
    const frame=document.createElement('span');
    frame.className='guide-frame';
    frame.setAttribute('aria-hidden','true');
    const picture=portrait('');
    const img=picture.querySelector('img');
    img.addEventListener('error',()=>{if(!picture.querySelector('source'))frame.hidden=true;});
    frame.append(picture);
    const heading=document.createElement('strong');
    heading.textContent=captions[phase];
    const detail=document.createElement('span');
    detail.textContent=text;
    guide.append(frame);
    guide.append(heading);
    box.replaceChildren(guide,detail);
  };
  // Only confirmed, owner-scoped success paths call this. Never submit work,
  // fetch media, change credits, or pull a user away from a different screen.
  const destinations=Object.freeze({
    videos:'Videos', photos:'Photos', plans:'AI Director plans', stories:'Story films',
    ads:'Advertisements', social:'Social videos', voice:'AI Voice', edits:'Video edits', characters:'Characters'
  });
  const withDestination=(box,text,phase,category,owner)=>{
    if(!box?.isConnected||!owner||!Object.hasOwn(destinations,category))return;
    window.neneCreationStatus(box,text,phase);
    let open=box.querySelector('[data-creation-destination]');
    if(!open){
      open=document.createElement('button');open.type='button';open.className='btn gold';
      box.append(open);
    }
    open.dataset.creationDestination=category;
    open.textContent=phase==='done'?'Open in My Creations':'Open '+destinations[category]+' in My Creations';
    open.onclick=async()=>{
      if(open.disabled||!box.isConnected)return;
      open.disabled=true;
      try{
        if(owner!==await window.neneAuthGetUserId?.()||!box.isConnected)return;
        if(category==='characters')await window.openFeature('characters');
        else await window.renderCreations(category);
      }catch(_){if(box.isConnected)open.textContent='Try opening '+destinations[category]+' again';}
      finally{open.disabled=false;}
    };
  };
  window.neneCreationReady=(box,text,category,owner)=>withDestination(box,text,'done',category,owner);
  // A confirmed saved result may be opened even if local preview or assembly fails.
  // Do not describe an unfinished full film as ready.
  window.neneCreationRecovery=(box,text,category,owner)=>withDestination(box,text,'recovery',category,owner);
})();

