/* Public, silent examples. The only route out is the existing prompt editor. */
(()=>{
 const samples=[
  ['lagos','Lagos After Dark','Lagos at night, a woman in gold with round glasses beside a luminous phoenix, lanterns rising over the bridge, cinematic warm reflections on water.'],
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
  for(const index of [1,2,3,0]){
   const [key,label]=samples[index],btn=document.createElement('button');
   btn.innerHTML='<img alt="" src="./'+key+'.webp"><span aria-hidden="true"></span>'+label;
   btn.hidden=index===0;
   btn.onclick=()=>{
    playing=true;select(index);
    hero.scrollIntoView({block:'center'});
    toggle.focus({preventScroll:true});
   };
   grid.append(btn);
  }
  more.onclick=()=>{
   const expand=grid.lastChild.hidden;
   grid.lastChild.hidden=!expand;grid.classList.toggle('expanded',expand);
   more.setAttribute('aria-expanded',String(expand));more.textContent=expand?'Show less':'See all ›';
  };
  select(0);
  const viewport=new IntersectionObserver(([entry])=>{visible=entry.intersectionRatio>=0.3;sync();},{threshold:[0,.3]});
  viewport.observe(hero);
  document.addEventListener('visibilitychange',sync);
  const cleanup=new MutationObserver(()=>{
   if(hero.isConnected)return;
   cleanup.disconnect();viewport.disconnect();document.removeEventListener('visibilitychange',sync);
   visible=false;sync();
  });
  cleanup.observe(document.getElementById('screen'),{childList:true});
 };
 window.mountPremiere();
})();
