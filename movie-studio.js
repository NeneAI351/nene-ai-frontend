/* Isolated Movie Studio. Explicit opt-in plus authenticated, server-side availability. */
(() => {
 'use strict';
 const prefix='/api/movie-studio', allowedMinutes=[5,10,15,30,60], allowedAspects=['16:9','9:16'];
 const idRE=/^[a-zA-Z0-9_-]{1,100}$/, enabled=()=>window.NENE_MOVIE_STUDIO_PREVIEW===true;
 let epoch=0, active=null, timer=null, movieDownloadRunning=false, activeNativeBridge=null;
 const controllers=new Set(), getOwner=()=>window.neneAuthGetUserId?.();
 const same=async(owner,version)=>{if(!owner||version!==epoch||await getOwner()!==owner||version!==epoch)throw Error('Account changed. Reopen AI Movie Studio.');};
 const text=v=>typeof v==='string'?v:'';
 const identifier=v=>{if(typeof v!=='string'||!idRE.test(v))throw Error('Invalid movie identifier.');return v;};
 const el=(tag,content='',cls='')=>{const n=document.createElement(tag);if(content)n.textContent=content;if(cls)n.className=cls;return n;};
 function btn(label,action,cls='btn secondary',disabled=false){const n=el('button',label,cls);n.type='button';n.disabled=disabled;n.onclick=action;return n;}
 function msg(s,role='status'){const n=el('p',s,'movie-notice');n.setAttribute('role',role);return n;}
 function field(caption,tag='input',placeholder='',max=2000){const label=el('label',caption,'movie-field'),input=el(tag);input.placeholder=placeholder;input.maxLength=max;label.append(input);return {label,input};}
 function allowed(path,method){return (method==='GET'&&(/^\/status$|^\/movies$|^\/movies\/[\w-]+(?:\/download-manifest|\/download-chunk\/\d+)?$|^\/uploads\/[\w-]+$/.test(path)))||(method==='POST'&&(/^\/plans$|^\/uploads$|^\/movies\/[\w-]+\/(confirm|cancel)$|^\/uploads\/[\w-]+\/complete$|^\/uploads\/[\w-]+\/parts\/\d+\/(ticket|confirm)$/.test(path)));}
 async function api(owner,version,path,{method='GET',data,raw,headers={}}={}){
  if(!enabled()||!allowed(path,method))throw Error('Movie Studio is not available.');
  await same(owner,version);const base=new URL(window.NENE_DIRECTOR_CONFIG?.backendUrl||'');
  if(base.protocol!=='https:'||base.username||base.password||base.search||base.hash)throw Error('Secure connection unavailable.');
  const token=await window.neneAuthGetAccessToken?.();await same(owner,version);let subject;try{subject=JSON.parse(atob(token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/'))).sub;}catch(_){}
  if(subject!==owner)throw Error('Sign in to use AI Movie Studio.');
  const controller=new AbortController();controllers.add(controller);const timeout=setTimeout(()=>controller.abort(),raw?120000:20000);
  try{const response=await fetch(base.href.replace(/\/$/,'')+prefix+path,{method,credentials:'omit',cache:'no-store',redirect:'error',signal:controller.signal,headers:{Authorization:'Bearer '+token,...headers,...(data?{'Content-Type':'application/json'}:{})},...(data?{body:JSON.stringify(data)}:raw?{body:raw}:{})});
   await same(owner,version);if(!response.ok){let detail;try{detail=(await response.json()).detail}catch(_){}throw Error(typeof detail==='string'?detail:'Movie Studio could not confirm the request.');}
   const value=await response.json();await same(owner,version);return value;
  }finally{controllers.delete(controller);clearTimeout(timeout);}
 }
 function normalizeStatus(s){return {enabled:s?.enabled===true,available:s?.available===true,reason:text(s?.reason),minutes:allowedMinutes.filter(x=>s?.allowed_minutes?.includes(x)),aspects:allowedAspects.filter(x=>s?.allowed_aspects?.includes(x)),story:s?.allowed_modes?.includes('story')===true,uploads:s?.upload_enabled===true&&s?.allowed_modes?.includes('uploads')===true,download:s?.download_enabled===true,maxUpload:Math.min(30,Number(s?.max_upload_minutes)||0)};}
 async function status(owner,version){return normalizeStatus(await api(owner,version,'/status'));}
 function selected(root,items,format,onSelect){let current=null;const row=el('div','','movie-chips');for(const v of items){const b=btn(format(v),()=>{current=v;for(const child of row.children)child.setAttribute('aria-pressed',String(child===b));onSelect?.(v)},'movie-chip');b.setAttribute('aria-pressed','false');row.append(b);if(current===null){current=v;b.setAttribute('aria-pressed','true');}}root.append(row);return ()=>current;}
 function clearPoll(){clearTimeout(timer);timer=null;}
 function draw(title,back,nav='create'){clearPoll();const root=el('main','','movie-studio');root.dataset.movieStudio='1';const h=el('div','','toolhead'),backBtn=btn('‹',back,'back');backBtn.setAttribute('aria-label','Back');h.append(backBtn,el('h1',title));root.append(h);window.setNav?.(nav);document.getElementById('screen').replaceChildren(root);active=root;return root;}
 const safeRoot=(root,version)=>root?.isConnected&&version===epoch;
 function stop(){epoch++;clearPoll();if(activeNativeBridge){try{Promise.resolve(activeNativeBridge.abort()).catch(()=>{});}catch(_){}}for(const c of controllers)c.abort();controllers.clear();document.querySelectorAll('[data-movie-entry]').forEach(n=>n.remove());if(active?.isConnected){active.replaceChildren(msg('Your account changed. Open Movie Studio again.'));}active=null;}
 window.addEventListener('nene-auth-changed',stop);
 async function attach(root,library=false){if(!enabled()||!root?.isConnected)return;const version=epoch;try{const owner=await getOwner();if(!owner)return;const s=await status(owner,version);if(!safeRoot(root,version)||!s.enabled||!s.available||root.querySelector('[data-movie-entry]'))return;const b=btn(library?'AI Movies':'AI Movie Studio',library?openLibrary:open,library?'card':'btn gold');b.dataset.movieEntry='1';if(library)b.append(el('small','Movie projects and completed films.'));root.append(b);}catch(_){}}
 async function open(){if(!enabled())return;const root=draw('AI Movie Studio',()=>window.neneOpenMediaEditing?.());root.append(msg('Checking Movie Studio availability…'));const version=epoch;try{const owner=await getOwner(),s=await status(owner,version);if(!safeRoot(root,version))return;root.lastChild.remove();if(!s.enabled||!s.available){root.append(msg(s.reason||'Movie Studio is not available yet.'));return;}
  root.append(el('p','Bring your story to the big screen. Create a whole film, one scene at a time.','movie-intro'));
  const cover=el('img','','movie-cover');cover.src='./movie-studio-cover.webp';cover.alt='Cinematic scene from a NENE AI movie test';root.append(cover);
  const story=btn('Create a movie with AI',()=>form(owner,version,s,'story'),'movie-card',!s.story);story.append(el('small','Turn a story into connected scenes, with a consistent cast and style.'));
  const uploads=btn('Make a movie from videos',()=>form(owner,version,s,'uploads'),'movie-card',!s.uploads);uploads.append(el('small',s.uploads?'Add clips of up to 30 minutes each.':'Video upload is not available yet.'));root.append(story,uploads,btn('My movie projects',openLibrary));
 }catch(e){if(safeRoot(root,version))root.lastChild.textContent=e.message;}}
 function form(owner,version,s,mode){const root=draw(mode==='story'?'Create a Movie':'Upload Your Videos',open);const title=field('Movie title','input','Give the movie a title',100);root.append(title.label,el('h2','Movie length'));const minutes=selected(root,s.minutes,x=>x+' min');root.append(el('h2','Aspect ratio'));const aspect=selected(root,s.aspects,x=>x);
  let planFingerprint='',planKey='';const files=[],list=el('div','','movie-upload-list');
  if(mode==='uploads'){root.append(msg('Add video clips of up to '+s.maxUpload+' minutes each.'));const n=el('input');n.type='file';n.accept='video/*';n.multiple=true;n.setAttribute('aria-label','Add video clips');root.append(n,list);
   n.onchange=async()=>{for(const file of n.files){if(!safeRoot(root,version))return;if(files.length>=2){notice.textContent='Choose at most two videos.';break;}const item={file,id:null,seconds:null,status:'Checking video…'};files.push(item);drawFiles();try{if(!/\.mp4$/i.test(file.name)||file.size<12||file.size>1024*1024*1024)throw Error('Choose an MP4 video smaller than 1 GB.');item.seconds=await duration(file);if(item.seconds>s.maxUpload*60)throw Error('Clip exceeds the permitted length.');item.status='Ready to upload';}catch(e){item.status=e.message;item.invalid=true;}drawFiles();}n.value='';};}
  function drawFiles(){list.replaceChildren();files.forEach((item,i)=>{const row=el('div','','movie-file');row.append(el('b',item.file.name),el('small',item.status),btn('Move up',()=>{if(i){[files[i-1],files[i]]=[files[i],files[i-1]];drawFiles();}},'movie-chip',i===0),btn('Remove',()=>{files.splice(i,1);drawFiles();},'movie-chip'));list.append(row);});}
  const prompt=field(mode==='story'?'Story or movie idea':'What should AI do with these videos?','textarea','Describe the story, scenes, mood and details…',4000),style=field('Visual style','input','e.g. Cinematic, animation, realistic',500),cast=field('Characters and continuity','textarea','Describe characters, locations and consistent details',1000),voice=field('Voices and sound','textarea','Describe narration, dialogue and sound',500);root.append(prompt.label,style.label,cast.label,voice.label);
  const notice=msg('Review the movie plan and its actual credit price before creating.');root.append(notice);
  const next=btn('Review movie plan',async()=>{if(!title.input.value.trim()||!prompt.input.value.trim()||!minutes()||!aspect()){notice.textContent='Enter a title, movie idea, length and aspect ratio.';return;}if(mode==='uploads'&&(!files.length||files.some(f=>!f.seconds||f.invalid))){notice.textContent='Select supported video clips first.';return;}next.disabled=true;notice.textContent='Preparing your movie plan…';
   try{const upload_ids=[];for(const f of files){await upload(owner,version,f,()=>drawFiles());upload_ids.push(f.id);}
    const data={mode,title:title.input.value.trim(),story_prompt:prompt.input.value.trim(),minutes:minutes(),aspect_ratio:aspect(),style:style.input.value,character_notes:cast.input.value,voice_notes:voice.input.value,...(upload_ids.length?{upload_ids}:{})};const fingerprint=JSON.stringify(data);if(fingerprint!==planFingerprint){planFingerprint=fingerprint;planKey=crypto.randomUUID();}
    const r=await api(owner,version,'/plans',{method:'POST',data:{...data,idempotency_key:planKey}});if(safeRoot(root,version))review(owner,version,s,r.movie);
   }catch(e){if(safeRoot(root,version)){notice.textContent=e.message;next.disabled=false;}}
  },'btn gold');root.append(next);
 }
 function duration(file){return new Promise((resolve,reject)=>{const video=el('video'),url=URL.createObjectURL(file);let timer;function finish(error){const seconds=video.duration;clearTimeout(timer);URL.revokeObjectURL(url);video.removeAttribute('src');error?reject(Error(error)):resolve(seconds);}video.preload='metadata';video.onloadedmetadata=()=>Number.isFinite(video.duration)&&video.duration>0?finish():finish('Could not confirm video length.');video.onerror=()=>finish('Could not read this video.');timer=setTimeout(()=>finish('Could not confirm video length.'),15000);video.src=url;});}
 function uploadURL(ticket,owner,upload,index,sha,length){
  if(!ticket||ticket.index!==index||ticket.sha256!==sha||ticket.length!==length||ticket.content_type!=='application/octet-stream'||ticket.expires_in>120||ticket.expires_in<1)throw Error('Upload ticket could not be verified.');
  const base=new URL(window.NENE_AUTH_CONFIG?.supabaseUrl),u=new URL(ticket.url),p=/^([a-z0-9]+)\.supabase\.co$/.exec(base.hostname)?.[1];
  const bucket=({'agchmegopyktwofcupny':'nene-media-staging','ofsfhxtpaudxhrgceoiz':'nene-media-production'})[p];
  const path='/storage/v1/s3/'+bucket+'/movie-uploads/'+encodeURIComponent(owner)+'/'+encodeURIComponent(upload)+'/'+String(index).padStart(3,'0')+'-'+sha+'.bin';
  const headers=(u.searchParams.get('X-Amz-SignedHeaders')||'').split(';');
  if(!bucket||base.protocol!=='https:'||u.protocol!=='https:'||!([base.origin,'https://'+p+'.storage.supabase.co'].includes(u.origin))||u.username||u.password||u.hash||u.pathname!==path||u.searchParams.get('X-Amz-Algorithm')!=='AWS4-HMAC-SHA256'||!['content-length','content-type','host'].every(x=>headers.includes(x))||!/^[0-9a-f]{64}$/.test(u.searchParams.get('X-Amz-Signature')||''))throw Error('Untrusted upload address.');
  const expires=Number(u.searchParams.get('X-Amz-Expires'));if(!Number.isInteger(expires)||expires<1||expires>120)throw Error('Invalid upload expiration.');
  return u.href;
 }
 async function upload(owner,version,item,update){
  await same(owner,version);
  item.requestKey=item.requestKey||crypto.randomUUID();
  let session=item.id?await api(owner,version,'/uploads/'+identifier(item.id)):await api(owner,version,'/uploads',{method:'POST',data:{request_key:item.requestKey,filename:item.file.name,size_bytes:item.file.size,duration_seconds:item.seconds,mime_type:'video/mp4'}});
  session=session.upload||session;item.id=identifier(session.id);
  if(session.status==='ready'){item.status='Upload verified';update();return;}
  const size=Number(session.part_size);if(!Number.isInteger(size)||size<1024||size>8*1024*1024)throw Error('Unsupported upload part size.');
  if(session.status==='pending'){
   for(let off=0,i=0;off<item.file.size;off+=size,i++){
    await same(owner,version);
    const part=item.file.slice(off,off+size),hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await part.arrayBuffer()))).map(n=>n.toString(16).padStart(2,'0')).join('');
    if(session.parts?.find(p=>p.index===i&&p.sha256===hash&&p.length===part.size))continue;
    for(let attempt=0;attempt<2;attempt++){
     const ticket=await api(owner,version,'/uploads/'+item.id+'/parts/'+i+'/ticket',{method:'POST',data:{sha256:hash,length:part.size}});
     const url=uploadURL(ticket,owner,item.id,i,hash,part.size);await same(owner,version);
     const controller=new AbortController();controllers.add(controller);let response;
     const timeout=setTimeout(()=>controller.abort(),120000);
     try{response=await fetch(url,{method:'PUT',body:part,headers:{'Content-Type':'application/octet-stream'},credentials:'omit',redirect:'error',cache:'no-store',referrerPolicy:'no-referrer',signal:controller.signal});}
     finally{clearTimeout(timeout);controllers.delete(controller);}
     await same(owner,version);
     if(response.ok)break;
     if(attempt===0&&[401,403].includes(response.status))continue;
     throw Error('Upload was interrupted. Your selected video is unchanged.');
    }
    const receipt=await api(owner,version,'/uploads/'+item.id+'/parts/'+i+'/confirm',{method:'POST',data:{sha256:hash,length:part.size}});
    if(receipt.sha256!==hash||receipt.length!==part.size)throw Error('Upload receipt could not be verified.');
    item.status='Uploaded '+Math.min(100,Math.floor((off+part.size)*100/item.file.size))+'%';update();
   }
   const r=await api(owner,version,'/uploads/'+item.id+'/complete',{method:'POST',data:{}});session=r.upload||r;
  }
  // A server verifies the actual video later. Never claim ready from a part receipt.
  item.status='Checking uploaded video…';update();
  for(let n=0;n<30;n++){
   await same(owner,version);
   if(session.status==='ready'){item.status='Upload verified';update();return;}
   if(['failed','expired'].includes(session.status))throw Error('Uploaded video did not pass verification.');
   await new Promise(resolve=>setTimeout(resolve,5000));await same(owner,version);
   const r=await api(owner,version,'/uploads/'+item.id);session=r.upload||r;
  }
  throw Error('Video is still being verified. Keep your selection and try Review movie plan again.');
 }

 function movieId(m){return identifier(m?.id);}
 function quote(m){const v=String(m?.total_credits??'');return /^\d{1,10}(?:\.\d{1,2})?$/.test(v)&&Number(v)>0?v:null;}
 function facts(root,m){root.append(el('h2',text(m.title)||'Your movie'),el('p',[Number(m.minutes)>0?m.minutes+' minutes':'',text(m.aspect_ratio),Number.isInteger(m.scene_count)?m.scene_count+' scenes':''].filter(Boolean).join(' • '),'movie-intro'));}
 function review(owner,version,s,m){const id=movieId(m),root=draw('Review and Confirm',open);facts(root,m);const q=quote(m),price=el('div','','movie-price');price.append(el('small','Total creation price'),el('strong',q===null?'Price unavailable':Number(q).toLocaleString(undefined,{maximumFractionDigits:2})+' credits'));root.append(price);
  if(m.outline_type==='structural_outline')root.append(msg('This is a structural draft, not an AI-written screenplay. Review every scene before confirming. Visual consistency is not guaranteed.'));
  if(Array.isArray(m.scene_prompts)){const details=el('details','','movie-scenes');details.append(el('summary','Review '+m.scene_prompts.length+' scene outlines'));const ol=el('ol');m.scene_prompts.forEach(p=>ol.append(el('li',text(p))));details.append(ol);root.append(details);}
  const notice=msg(text(m.pricing_policy)||'Creation only starts after you confirm the displayed price.');root.append(notice);
  const confirm=btn('Confirm and create movie',async()=>{confirm.disabled=true;notice.textContent='Confirming your movie. Do not submit again.';try{const r=await api(owner,version,'/movies/'+id+'/confirm',{method:'POST',data:{quote_credits:q,idempotency_key:id}});if(safeRoot(root,version))progress(owner,version,s,r.movie);}catch(e){if(!safeRoot(root,version))return;notice.textContent=e.message+' Check your movie project before trying again.';root.append(btn('Check movie status',()=>loadMovie(owner,version,s,id,root)));}},'btn gold',q===null||m.status!=='draft');root.append(confirm,btn('Back to movie projects',openLibrary));
 }
 async function loadMovie(owner,version,s,id,root){try{const r=await api(owner,version,'/movies/'+identifier(id));if(!safeRoot(root,version))return;showMovie(owner,version,s,r.movie);}catch(e){if(safeRoot(root,version))root.append(msg(e.message,'alert'));}}
 function showMovie(owner,version,s,m){if(m.status==='draft')review(owner,version,s,m);else if(m.status==='completed'&&(m.output_ready===true||m.download_available===true))ready(owner,version,s,m);else progress(owner,version,s,m);}
 function progress(owner,version,s,m){const id=movieId(m),root=draw('Movie Progress',openLibrary);facts(root,m);const status=String(m.status||'').replaceAll('_',' ');root.append(el('h2',status||'Checking movie…'));if(m.status==='paused')root.append(msg(text(m.reason)||'Movie creation is paused. Check your credits or project status.'));
  const done=Number(m.completed_scenes),total=Number(m.scene_count);if(Number.isFinite(done)&&Number.isFinite(total)&&done>=0&&done<=total&&total>0){const bar=el('progress');bar.max=total;bar.value=done;bar.setAttribute('aria-label','Completed scenes');root.append(bar,el('p',done+' of '+total+' scenes completed'));}
  const terminal=['failed','cancelled','completed'].includes(m.status);root.append(msg(terminal?(m.status==='completed'?'The job reports completion. Waiting for a verified movie file.':text(m.error)||'Movie creation stopped. Check the project for details.'):'Your movie is processed in the background. You may leave this screen and check My Creations.'),btn('Open in My Creations',openLibrary,'btn gold'),btn('Refresh progress',()=>loadMovie(owner,version,s,id,root)));
  if(!terminal)timer=setTimeout(()=>{if(safeRoot(root,version))loadMovie(owner,version,s,id,root);},10000);
 }
 function ready(owner,version,s,m){const root=draw('Your Movie Is Ready',openLibrary,'creations');facts(root,m);root.append(msg('Your verified movie is ready in My Creations. Tap Download movie to save it to your phone.'));
  const native=window.NENEMovieNativeDownload,nativeReady=typeof native?.begin==='function'&&typeof native?.append==='function'&&typeof native?.finish==='function'&&typeof native?.abort==='function';
  const canDownload=s.download&&m.download_available===true&&Number.isSafeInteger(m.size_bytes)&&m.size_bytes>0&&!!window.NENEMovieDownload&&(nativeReady||typeof window.showSaveFilePicker==='function');
  const downloadBtn=btn('Download movie',async()=>{if(movieDownloadRunning)return;movieDownloadRunning=true;downloadBtn.disabled=true;try{await download(owner,version,m,root,nativeReady?native:null);}catch(e){if(safeRoot(root,version))root.append(msg(e.message,'alert'));}finally{movieDownloadRunning=false;if(safeRoot(root,version))downloadBtn.disabled=false;}},'btn gold',!canDownload);root.append(downloadBtn);if(!canDownload)root.append(msg('Secure large-film download is not available on this device yet.'));root.append(btn('Open in My Creations',openLibrary));
 }
 async function download(owner,version,m,root,native){const handle=native?null:await window.showSaveFilePicker({suggestedName:'NENE-AI-movie.mp4',types:[{description:'MP4 movie',accept:{'video/mp4':['.mp4']}}]});await same(owner,version);const controller=new AbortController();controllers.add(controller);activeNativeBridge=native;const info=msg('Downloading verified movie…');root.append(info);
  try{const receipt=await window.NENEMovieDownload.transfer({owner,id:movieId(m),size:m.size_bytes,api:path=>api(owner,version,path),same:()=>same(owner,version),storageBase:window.NENE_AUTH_CONFIG?.supabaseUrl,controller,sinkFactory:(manifest,check)=>native?window.NENEMovieDownload.nativeSink(native,manifest,check):window.NENEMovieDownload.browserSink(handle,manifest,check),progress:(done,total)=>{if(safeRoot(root,version))info.textContent='Downloaded '+Math.floor(done*100/total)+'%';}});
   await same(owner,version);if(safeRoot(root,version))info.textContent=receipt.location==='gallery-videos'?'Movie safely saved to Gallery → NENE AI.':'Movie saved to your selected folder and verified.';
  }catch(error){if(safeRoot(root,version))info.textContent='Download stopped. Tap Download movie to continue if possible.';throw error;}finally{activeNativeBridge=null;controllers.delete(controller);}
 }
 async function openLibrary(){if(!enabled())return;const root=draw('AI Movies',()=>window.renderCreations?.(),'creations');root.append(msg('Loading your movie projects…'));const version=epoch;try{const owner=await getOwner(),s=await status(owner,version);if(!safeRoot(root,version))return;root.lastChild.remove();if(!s.enabled||!s.available){root.append(msg(s.reason||'Movie Studio is not available.'));return;}const r=await api(owner,version,'/movies');if(!safeRoot(root,version))return;const rows=Array.isArray(r.movies)?r.movies:[];if(!rows.length)root.append(msg('No movie projects yet.'));for(const movie of rows){let id;try{id=movieId(movie);}catch(_){continue;}const b=btn(text(movie.title)||'Movie project',()=>loadMovie(owner,version,s,id,root),'movie-card');b.append(el('small',text(movie.status).replaceAll('_',' ')));root.append(b);}root.append(btn('Create a movie',open,'btn gold'));}catch(e){if(safeRoot(root,version))root.append(msg(e.message,'alert'));}}
 window.NENEMovieStudio=Object.freeze({attach,open,openLibrary});
})();
