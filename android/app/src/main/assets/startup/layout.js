/* Compact Studio discovery with native horizontal swiping and accessible controls. */
(() => {
  'use strict';
  const tools = [
    ['🎭','Character Studio','Create reusable characters, outfits and reference looks.','characters'],
    ['✍️','AI Script Writer','Turn an idea into a script with scenes and dialogue.','script'],
    ['🎙️','AI Voice','Create and preview narration or dialogue.','voice'],
    ['🎵','Music + SFX','Import music and sound effects into your film.','audio'],
    ['💬','Captions','Add timed text and import or export SRT.','captions'],
    ['🌍','Translate & Dub','Translate a script or subtitles and create a voiceover.','translate'],
    ['✂️','AI Video Editor','Join clips, add captions and sound, then export.','editor'],
    ['🏷️','Brand Kit','Save your brand name, colors, fonts and guidelines.','brand'],
    ['📐','Formats & Reframe','Reframe videos for different platforms.','formats'],
  ];
  if (window.NENE_PHOTO_DESIGN_PREVIEW === true) {
    tools.push(['📷', 'Video or Picture Editing', 'Edit a video or combine and edit pictures.', 'photo-design']);
  }
  const node=(tag,text,cls)=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=text;if(cls)el.className=cls;return el;};
  const card = ([icon,title,description,key]) => {
    const button=node('button',undefined,'tool-mini');button.type='button';button.dataset.studioTool=key;
    const image=node('div',icon);image.setAttribute('aria-hidden','true');image.style.fontSize='22px';
    button.append(image,node('b',title),node('small',description));
    // Reuse the existing account-protected tool entry point.
    button.onclick=()=>window.openFeature(key);return button;
  };
  function mount(container){
    container.replaceChildren();
    const track=node('div',undefined,'studio-track');track.tabIndex=0;track.setAttribute('role','region');
    track.setAttribute('aria-roledescription','carousel');track.setAttribute('aria-label','AI Studio tools. Swipe left or right, or use the page controls.');
    // Create has no separate Edit shortcut. Keep the editor on its first swipe page.
    const cards=tools.slice();
    if(container.hasAttribute('data-create-tools')){
      const editorIndex=cards.findIndex(tool=>tool[3]==='photo-design');
      if(editorIndex>3)cards.splice(3,0,cards.splice(editorIndex,1)[0]);
    }
    const pages=[];
    for(let start=0;start<tools.length;start+=4){
      const page=node('div',undefined,'studio-page');page.setAttribute('role','group');page.setAttribute('aria-label',`Tools ${start+1} to ${Math.min(start+4,tools.length)} of ${tools.length}`);
      for(const tool of cards.slice(start,start+4))page.append(card(tool));track.append(page);pages.push(page);
    }
    const controls=node('div',undefined,'studio-controls');
    const previous=node('button','‹','studio-page-button'),next=node('button','›','studio-page-button');
    previous.type=next.type='button';previous.setAttribute('aria-label','Previous AI Studio page');next.setAttribute('aria-label','Next AI Studio page');
    const dots=node('div',undefined,'studio-dots');dots.setAttribute('role','group');dots.setAttribute('aria-label','Choose AI Studio page');
    const status=node('span','1 / 3','studio-page-status');status.setAttribute('aria-live','polite');status.setAttribute('aria-atomic','true');
    let current=0;
    function update(index){current=Math.max(0,Math.min(pages.length-1,index));previous.disabled=current===0;next.disabled=current===pages.length-1;
      for(const [i,dot] of [...dots.children].entries())dot.setAttribute('aria-current',String(i===current));status.textContent=`${current+1} / ${pages.length}`;}
    function step(){return pages.length>1?(pages[1].offsetLeft-pages[0].offsetLeft || Math.max(1,track.clientWidth-12)):1;}
    function go(index){index=Math.max(0,Math.min(pages.length-1,index));update(index);
      const reduced=window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      if(typeof track.scrollTo==='function')track.scrollTo({left:index*step(),behavior:reduced?'auto':'smooth'});else track.scrollLeft=index*step();}
    for(let index=0;index<pages.length;index++){
      const dot=node('button',undefined,'studio-dot');dot.type='button';dot.setAttribute('aria-label',`Show AI Studio page ${index+1} of ${pages.length}`);
      const indicator=node('span');indicator.setAttribute('aria-hidden','true');dot.append(indicator);dot.onclick=()=>go(index);dots.append(dot);
    }
    previous.onclick=()=>go(current-1);next.onclick=()=>go(current+1);
    track.addEventListener('scroll',()=>update(Math.round(track.scrollLeft/step())),{passive:true});
    track.addEventListener('keydown',event=>{
      if(event.target!==track)return;
      const target={ArrowRight:current+1,ArrowLeft:current-1,Home:0,End:pages.length-1}[event.key];
      if(target!==undefined){event.preventDefault();go(target);}
    });
    controls.append(previous,dots,status,next);container.append(track,controls);update(0);
  }
  window.neneMountStudioSections=()=>{
    document.querySelectorAll('[data-studio-carousel]').forEach(mount);
    document.querySelectorAll('.recent-projects [data-project-id]').forEach(button=>{
      button.onclick=()=>window.openProject(button.dataset.projectId);
    });
  };
  window.neneOpenStudio=()=>{
    const main=node('main');const header=node('div',undefined,'toolhead');const back=node('button','‹','back');back.type='button';back.setAttribute('aria-label','Back to Home');back.onclick=()=>window.renderHome();
    header.append(back,node('h1','AI Studio'));
    const banner=node('button',undefined,'story-banner camera-banner');
    banner.type='button';
    banner.append(node('strong','AI Director'),node('small','Plan your next film'),node('span',''));
    banner.onclick=()=>window.openTool('director');
    main.append(header,banner,node('h2','All tools'));
    const grid=node('div',undefined,'studio-all-grid');for(const tool of tools)grid.append(card(tool));main.append(grid);
    window.setNav('create');document.getElementById('screen').replaceChildren(main);window.scrollTo?.({top:0,behavior:'auto'});
  };
  const fullscreenButton=document.getElementById('neneFullscreenButton');
  function fullscreenLabel(){if(!fullscreenButton)return;const on=!!document.fullscreenElement;fullscreenButton.setAttribute('aria-label',on?'Exit full screen':'Enter full screen');fullscreenButton.title=on?'Exit full screen':'Full screen';fullscreenButton.setAttribute('aria-pressed',String(on));}
  if(fullscreenButton){fullscreenButton.onclick=async()=>{
    try{
      if(document.fullscreenElement){if(document.exitFullscreen)await document.exitFullscreen();}
      else if(document.documentElement.requestFullscreen)await document.documentElement.requestFullscreen();
      else throw new Error('unsupported');
      fullscreenLabel();
    }catch(_){if(typeof window.toast==='function')window.toast('Full screen is unavailable here. Add NENE AI to your home screen for an app view.');}
  };document.addEventListener('fullscreenchange',fullscreenLabel);fullscreenLabel();}

  const appScreen=document.getElementById('screen');
  const pageKey='nene_last_page_v1';
  let pendingPage=null,booting=true,routeRevision=0,navigationDepth=0;
  try{pendingPage=JSON.parse(sessionStorage.getItem(pageKey)||'null');}catch(_){}
  const pageMethods=['renderHome','renderCreations','renderProfile','renderCreateHub','renderProjects','renderJobCenter','openFeature','openTool','openProject','neneOpenStudio','neneOpenDirector','neneOpenScriptWriter','neneOpenVideoStudio','neneOpenSocialContent','neneOpenAdvertisement','neneOpenVideoEditor'];
  const validPage=p=>p&&pageMethods.includes(p.method)&&(p.arg===undefined||typeof p.arg==='string'&&/^[a-zA-Z0-9_-]{1,80}$/.test(p.arg));
  if(!validPage(pendingPage)||pendingPage.method==='renderHome')pendingPage=null;
  if(pendingPage)appScreen?.setAttribute('aria-busy','true');
  for(const method of pageMethods){
    const original=window[method];if(typeof original!=='function')continue;
    window[method]=function(...args){
      const outer=navigationDepth===0;navigationDepth++;
      try{return original.apply(this,args);}finally{navigationDepth--;
        if(outer&&!booting){const revision=++routeRevision;const arg=typeof args[0]==='string'?args[0]:undefined;
          Promise.resolve(window.neneAuthGetUserId?.()).then(owner=>{if(revision!==routeRevision)return;
            try{if(owner&&validPage({method,arg}))sessionStorage.setItem(pageKey,JSON.stringify({owner,method,...(arg?{arg}:{} )}));else sessionStorage.removeItem(pageKey);}catch(_){}
          }).catch(()=>{});
        }
      }
    };
  }
  window.addEventListener('nene-auth-changed',()=>{if(!booting){routeRevision++;try{sessionStorage.removeItem(pageKey);}catch(_){}}});
  async function restorePage(){
    try{
      if(typeof window.neneAuthGetUserId!=='function')return;
      await window.syncLocalAccount?.(false);
      const owner=await window.neneAuthGetUserId();
      if(!owner||!pendingPage||pendingPage.owner!==owner){try{sessionStorage.removeItem(pageKey);}catch(_){}return;}
      if(typeof window[pendingPage.method]==='function')await window[pendingPage.method](pendingPage.arg);
    }catch(_){try{sessionStorage.removeItem(pageKey);}catch(_){}window.renderHome?.();}
    finally{booting=false;pendingPage=null;document.documentElement.removeAttribute('data-nene-restoring');appScreen?.removeAttribute('aria-busy');appScreen?.dispatchEvent(new Event('nene-page-restored'));}
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>void restorePage(),{once:true});else void restorePage();

  // Keep one in-app history entry. A creator returns to Create first;
  // Create itself and non-creator screens retain the existing Home behavior.
  if(appScreen&&window.history?.pushState){
    let toolEntry=window.history.state?.neneView==='tool',returning=false;
    const isHome=()=>!!appScreen.querySelector('#homePaidBalance');
    const markHome=()=>window.history.replaceState({...window.history.state,neneView:'home'},'');
    if(isHome()&&!pendingPage){toolEntry=false;markHome();}
    const sync=()=>{
      if(!appScreen.firstElementChild||returning||booting)return;
      if(isHome()){
        if(toolEntry){toolEntry=false;returning=true;window.history.back();}
        else markHome();
      }else if(!toolEntry){
        window.history.pushState({...window.history.state,neneView:'tool'},'');toolEntry=true;
      }
    };
    new MutationObserver(sync).observe(appScreen,{childList:true});
    appScreen.addEventListener('nene-page-restored',sync);
    window.addEventListener('popstate',()=>{
      const finishingHomeNavigation=returning;
      returning=false;toolEntry=false;
      if(finishingHomeNavigation&&!isHome()){
        // A newer tap chose another screen while the Home history change was pending.
        sync();return;
      }
      const onCreate=!!document.querySelector('.nav[data-nav="create"].active');
      const onDirectory=!!appScreen.querySelector('.tool-directory');
      const hadDialog=!!document.querySelector('dialog[open],#modal.show,.video-choice-overlay');
      document.querySelectorAll('dialog[open]').forEach(d=>d.close());
      window.closeModal?.();
      if(onCreate&&hadDialog){
        const picker=document.querySelector('.video-choice-overlay');
        if(picker)picker.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));
        // The original tool and its draft stay open when closing a modal.
        sync();return;
      }
      if(onCreate&&!onDirectory&&typeof window.renderCreateHub==='function'){
        // Re-establish the one in-app entry, then use the tool's own back
        // action so existing save/busy checks and nested navigation still run.
        sync();
        const back=appScreen.querySelector('.toolhead .back');
        if(back){if(!back.disabled)back.click();}
        else window.renderCreateHub();
        return;
      }
      if(!isHome())window.renderHome();
      markHome();
    });
  }
  window.neneMountStudioSections();
})();
