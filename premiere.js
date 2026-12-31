/* Public, silent examples. The only route out is the existing prompt editor. */
(()=>{
 const samples=[
  ['lagos','NENE AI','Lagos at night, a woman in gold with round glasses beside a luminous phoenix, lanterns rising over the bridge, cinematic warm reflections on water.'],
  ['smile','Live action','A cinematic close-up of a young Nigerian man in a navy jacket smiling at his partner in a sunlit park. Warm natural light, shallow focus.'],
  ['amber','Product ad','Luxury amber perfume bottle, golden liquid splashes and glints of light against dark velvet, slow motion macro product film.'],
  ['cub','Animation','A tiny animated lion cub with teal eyes following a golden firefly through a magical blue forest, expressive 3D animation.']
 ];
 window.mountPremiere=()=>{
  const hero=document.querySelector('.premiere');
  if(!hero||hero.dataset.ready)return;
  hero.dataset.ready='1';
  const home=hero.parentElement,film=hero.querySelector('.film'),toggle=hero.querySelector('.film-play'),bar=hero.querySelector('progress');
  const grid=home.querySelector('#examples'),more=home.querySelector('.explore-title button');
  const range=home.querySelector('.comparison input');
  range.oninput=()=>range.parentNode.style.setProperty('--split',range.value+'%');
  let current=0,video,elapsed=0,last,frame,visible=false;
  let playing=!(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches||navigator.connection?.saveData);
  function tick(now){
   elapsed+=Math.min(now-last,100);last=now;
   bar.value=video?.duration ? video.currentTime/video.duration : (elapsed%6000)/6000;
   frame=requestAnimationFrame(tick);
  }
  function sync(){
   const active=playing&&visible&&!document.hidden;
   cancelAnimationFrame(frame);
   toggle.textContent="";
   toggle.setAttribute('aria-label',playing?'Pause preview':'Play preview');
   film.classList.toggle('running',active);
   if(active){
    last=performance.now();
    frame=requestAnimationFrame(tick);
    const clip=video;
    clip?.play().catch(()=>{if(clip===video&&!clip.paused)return;
     if(clip===video&&visible&&!document.hidden&&playing){playing=false;sync();}
    });
   }else video?.pause();
  }
  function select(index){
   video?.pause();video=null;
   current=index;elapsed=0;bar.value=0;
   const [key,label]=samples[index];
   film.replaceChildren();film.dataset.scene=key;
   hero.querySelector('h1').textContent=label;
   film.style.backgroundImage='url("./'+key+'.webp")';
   if(key==='cub'||key==='smile'){
    video=document.createElement('video');
    video.muted=video.loop=video.playsInline=true;
    video.preload='none';video.poster='./'+key+'.webp';video.src='./'+key+'.webm';
    film.append(video);
   }else{
    for(let i=0;i<18;i++){
     const dot=document.createElement('i');
     dot.style.cssText='left:'+((i*37)%100)+'%;animation-delay:-'+(i/3)+'s';
     film.append(dot);
    }
   }
   sync();
  }
  toggle.onclick=()=>{playing=!playing;sync();};
  hero.querySelector('.try-style').onclick=async()=>{
   const prompt=samples[current][2];
   await window.openTool('text');
   const field=document.querySelector('#screen textarea#prompt[name=idea]');
   if(field&&!field.value){
    field.value=prompt;
    field.dispatchEvent(new Event('input',{bubbles:true}));
   }
  };
  const cardMeta={
   smile:{type:'Live action',detail:'Social style',duration:1.9},
   amber:{type:'Product ad',detail:'Image concept'},
   cub:{type:'Animation',detail:'3D animation',duration:1.6},
   lagos:{type:'Cinematic film',detail:'Image concept'}
  };
  const uploads=[
   ['08','Spotlight moment','Stage performance',6.59],
   ['06','A kind moment','Cinematic live action',6.62],
   ['04','Animal adventure','Animated story',21.4],
   ['01','Little emotions','Character moment',6.59],
   ['02','Road scene','Cinematic live action',6.59],
   ['03','City character','3D animation',6.59],
   ['05','Tense conversation','Character dialogue',6.62],
   ['07','Night street','Cinematic scene',8],
   ['09','Living room scene','Character dialogue',6.59],
   ['10','Quiet moment','Emotional close-up',6.59]
  ];
  let uploadPreview=null;
  function closeUploadedPreview(restoreFocus=true){
   if(!uploadPreview)return;
   const p=uploadPreview;uploadPreview=null;
   document.removeEventListener('visibilitychange',p.onVisibility);
   p.video.pause();p.video.removeAttribute('src');p.video.load();
   try{if(p.dialog.open&&typeof p.dialog.close==='function')p.dialog.close();}catch(_){}
   p.dialog.remove();
   if(restoreFocus&&p.button.isConnected)p.button.focus({preventScroll:true});
  }
  function openUploadedPreview([key,title,detail,duration],button){
   closeUploadedPreview(false);
   playing=false;sync();
   const dialog=document.createElement('dialog');dialog.className='showcase-dialog';
   dialog.setAttribute('aria-labelledby','showcase-preview-title');
   const heading=document.createElement('div');heading.className='showcase-dialog-header';
   const caption=document.createElement('div');
   const h=document.createElement('h2');h.id='showcase-preview-title';h.textContent=title;
   const sub=document.createElement('small');sub.textContent=`${detail} • ${duration}s`;
   caption.append(h,sub);
   const close=document.createElement('button');close.type='button';close.className='showcase-dialog-close';close.textContent='✕';close.setAttribute('aria-label','Close video preview');
   heading.append(caption,close);
   const clip=document.createElement('video');clip.controls=true;clip.playsInline=true;clip.preload='none';clip.poster=`./showcase-media/creation-${key}.webp`;clip.setAttribute('aria-label',title+' preview');
   const status=document.createElement('p');status.className='showcase-dialog-status';status.setAttribute('role','status');status.textContent='';status.hidden=true;
   dialog.append(heading,clip,status);home.append(dialog);
   const onVisibility=()=>{if(document.hidden)clip.pause();};
   uploadPreview={dialog,video:clip,button,onVisibility};
   close.onclick=()=>closeUploadedPreview();
   dialog.addEventListener('close',()=>{if(uploadPreview?.dialog===dialog)closeUploadedPreview();});
   dialog.addEventListener('cancel',e=>{e.preventDefault();closeUploadedPreview();});
   dialog.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();closeUploadedPreview();}});
   clip.addEventListener('error',()=>{if(uploadPreview?.dialog===dialog){status.hidden=false;status.textContent='Preview unavailable. Reconnect and try again.';}});
   clip.addEventListener('play',()=>{status.hidden=true;});
   document.addEventListener('visibilitychange',onVisibility);
   if(typeof dialog.showModal==='function')dialog.showModal();else{dialog.setAttribute('open','');dialog.setAttribute('aria-modal','true');}
   close.focus({preventScroll:true});
   clip.src=`./showcase-media/creation-${key}.mp4`;
   Promise.resolve(clip.play()).catch(()=>{if(uploadPreview?.dialog===dialog){status.hidden=false;status.textContent='Tap Play to watch this video.';}});
  }
  grid.classList.add('showcase-cards');
  function loadPoster(btn){const img=btn.querySelector('img');if(img&&!img.hasAttribute('src'))img.src=img.dataset.showcasePoster;}
  function addCard({title,detail,duration,poster,visible,action}){
   const btn=document.createElement('button'),isVideo=typeof duration==='number';
   btn.type='button';btn.className='showcase-card';
   btn.setAttribute('aria-label',`${isVideo?'Play':'View'} ${title}, ${isVideo?`${duration} second clip`:'image concept'}`);
   const visual=document.createElement('div');visual.className='showcase-visual';
   const img=document.createElement('img');img.dataset.showcasePoster=poster;img.alt='';img.loading='lazy';img.decoding='async';
   const icon=document.createElement('span');icon.className=isVideo?'showcase-play':'showcase-view';icon.setAttribute('aria-hidden','true');if(!isVideo)icon.textContent='View';
   const badge=document.createElement('small');badge.className='showcase-duration';badge.textContent=isVideo?`${duration}s`:'Image';
   visual.append(img,icon,badge);
   const copy=document.createElement('div');copy.className='showcase-copy';
   const name=document.createElement('b');name.textContent=title;
   const meta=document.createElement('small');meta.textContent=detail;
   copy.append(name,meta);btn.append(visual,copy);
   btn.hidden=!visible;if(visible)loadPoster(btn);
   btn.onclick=()=>action(btn);
   grid.append(btn);
  }
  for(const [position,entry] of uploads.entries()){
   const [key,title,detail,duration]=entry;
   addCard({title,detail,duration,poster:`./showcase-media/creation-${key}.webp`,visible:position<3,action:btn=>openUploadedPreview(entry,btn)});
  }
  for(const index of [1,2,3,0]){
   const [key]=samples[index],meta=cardMeta[key];
   addCard({title:meta.type,detail:meta.detail,duration:meta.duration,poster:'./'+key+'.webp',visible:false,action:()=>{
    playing=true;select(index);hero.scrollIntoView({block:'center'});toggle.focus({preventScroll:true});
   }});
  }
  more.onclick=()=>{
   const expand=more.getAttribute('aria-expanded')!=='true';
   for(const [position,btn] of [...grid.children].entries()){
    btn.hidden=!expand&&position>=3;
    if(!btn.hidden)loadPoster(btn);
   }
   grid.classList.toggle('expanded',expand);
   more.setAttribute('aria-expanded',String(expand));more.textContent=expand?'Show less':'See all ›';
  };
  select(0);
  const viewport=new IntersectionObserver(([entry])=>{visible=entry.intersectionRatio>=0.3;sync();},{threshold:[0,.3]});
  viewport.observe(hero);
  document.addEventListener('visibilitychange',sync);
  const cleanup=new MutationObserver(()=>{
   if(hero.isConnected)return;
   closeUploadedPreview(false);
   cleanup.disconnect();viewport.disconnect();document.removeEventListener('visibilitychange',sync);
   visible=false;sync();
  });
  cleanup.observe(document.getElementById('screen'),{childList:true});
 };
 window.mountPremiere();
})();
