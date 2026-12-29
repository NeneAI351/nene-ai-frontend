/* A presentation-only enhancement. The studio owns the job and its status text. */
(()=>{
  const captions={
    queued:'In the queue',
    video:'Bringing your idea to life…',
    photo:'Working on your picture…',
    story:'Bringing your story to life…',
    combining:'One last touch…',
    done:'Your creation is ready!'
  };
  window.neneCreationStatus=(box,text,phase)=>{
    if(!captions[phase]||!box.isConnected){box.textContent=text;return;}
    const previous=box.firstElementChild;
    if(previous?.classList.contains('creation-guide')&&previous.dataset.phase===phase){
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
    const picture=document.createElement('picture');
    const img=document.createElement('img');
    img.alt='';
    img.onerror=()=>{frame.hidden=true;};
    if(!navigator.connection?.saveData){
      const motion=document.createElement('source');
      motion.media='(prefers-reduced-motion: no-preference)';
      motion.srcset='./nene-wink.webp';
      picture.append(motion);
    }
    picture.append(img);
    img.src='./nene-still.webp';
    frame.append(picture);
    const heading=document.createElement('strong');
    heading.textContent=captions[phase];
    const detail=document.createElement('span');
    detail.textContent=text;
    guide.append(frame);
    if(phase!=='done')guide.append(heading);
    box.replaceChildren(guide,detail);
  };
})();
