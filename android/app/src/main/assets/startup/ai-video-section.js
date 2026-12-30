/* AI Video Edit section processing only. The full original never leaves the device. */
(()=>{
'use strict';
const root=new URL('./',document.currentScript.src);
const core='https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/umd/';
const MAX=160*1024*1024, MAX_CLIP=32*1024*1024;
let library;
function parseTime(value){
 const s=String(value??'').trim();
 if(/^\d{1,3}$/.test(s))return Number(s);
 const m=s.match(/^(\d{1,2}):([0-5]\d)$/);
 if(!m)throw Error('Enter a time such as 02:15.');
 return Number(m[1])*60+Number(m[2]);
}
function formatTime(t){const n=Math.max(0,Math.floor(t));return String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');}
function validateRange(start,end,total){
 const a=parseTime(start),b=parseTime(end);
 if(!Number.isFinite(total)||total<1||total>300.1)throw Error('Choose a video up to five minutes.');
 if(a<0||b<=a||b>total+.04||b-a>10)throw Error('Select an edit from 1 to 10 seconds within the video.');
 return {start:a,end:b,duration:b-a,total};
}
function extractArgs(range){
 return ['-ss',String(range.start),'-i','original.mp4','-t',String(range.duration),'-map','0:v:0','-map','0:a:0?',
 '-vf',"scale='min(854,iw)':'min(854,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2,fps=24",
 '-c:v','libx264','-preset','ultrafast','-crf','22','-pix_fmt','yuv420p','-c:a','aac','-b:a','128k','-movflags','+faststart','-y','section.mp4'];
}
function mergeArgs(range,width,height,fps){
 width=Math.floor(width/2)*2;height=Math.floor(height/2)*2;
 if(!Number.isInteger(width)||!Number.isInteger(height)||width<2||height<2||width*height>8294400)throw Error('Unsupported original dimensions.');
 if(!Number.isFinite(fps)||fps<1||fps>120)fps=30;
 const normal='scale='+width+':'+height+':force_original_aspect_ratio=decrease,pad='+width+':'+height+':(ow-iw)/2:(oh-ih)/2,setsar=1,fps='+fps+',format=yuv420p';
 const filters=[],parts=[];let n=0;
 if(range.start>0){filters.push('[0:v]trim=start=0:end='+range.start+',setpts=PTS-STARTPTS,'+normal+'[p'+n+']');parts.push('[p'+n+']');n++;}
 // Fit the AI output to the original frame without stretching. Hold at most
 // its last frame if the model returns a slightly short clip, then trim to
 // the exact paid interval. Original audio is kept for the entire film.
 filters.push('[1:v]setpts=PTS-STARTPTS,scale='+width+':'+height+':force_original_aspect_ratio=decrease,pad='+width+':'+height+':(ow-iw)/2:(oh-ih)/2,setsar=1,fps='+fps+',tpad=stop_mode=clone:stop_duration='+range.duration+',trim=duration='+range.duration+',setpts=PTS-STARTPTS,format=yuv420p[p'+n+']');parts.push('[p'+n+']');n++;
 if(range.end<range.total-.04){filters.push('[0:v]trim=start='+range.end+',setpts=PTS-STARTPTS,'+normal+'[p'+n+']');parts.push('[p'+n+']');n++;}
 filters.push(parts.join('')+'concat=n='+parts.length+':v=1:a=0[out]');
 return ['-i','original.mp4','-i','edited.mp4','-filter_complex',filters.join(';'),'-map','[out]','-map','0:a:0?','-t',String(range.total),'-c:v','libx264','-preset','ultrafast','-crf','20','-pix_fmt','yuv420p','-c:a','aac','-b:a','160k','-movflags','+faststart','-y','full.mp4'];
}
function loadWrapper(path){
 return new Promise((ok,no)=>{
  const script=document.createElement('script');let done=false;
  const finish=success=>{if(done)return;done=true;clearTimeout(timer);script.onload=script.onerror=null;
    if(success&&window.FFmpegWASM?.FFmpeg)ok();else{script.remove();no(Error('Local video tools could not load.'));}};
  const timer=setTimeout(()=>finish(false),15000);
  script.src=new URL(path,root).href;script.onload=()=>finish(true);script.onerror=()=>finish(false);document.head.append(script);
 });
}
function loadLibrary(){
 if(window.FFmpegWASM?.FFmpeg)return Promise.resolve();
 if(!library)library=loadWrapper('vendor/ffmpeg/ffmpeg.js?v=0.12.15')
   .catch(()=>loadWrapper('vendor/ffmpeg/ffmpeg.js'))
   .catch(()=>{library=null;throw Error('Local video tools could not load. Reconnect and retry. No additional credits were used by local processing.');});
 return library;
}
async function withEngine(signal,onStage,fn){
 if(signal?.aborted)throw Error('Video preparation cancelled.');
 let ffmpeg;const urls=[],controller=new AbortController();let rejectAbort;
 const aborted=new Promise((_,reject)=>rejectAbort=reject);aborted.catch(()=>{});
 const stop=()=>{controller.abort();ffmpeg?.terminate();rejectAbort(Error('Local video processing stopped. You can resume without another charge.'));};
 const timeout=setTimeout(stop,900000);signal?.addEventListener('abort',stop,{once:true});
 const checked=p=>Promise.race([p,aborted]);
 async function asset(name,type){let r=await fetch(core+name,{credentials:'omit',signal:controller.signal,cache:'force-cache'});if(!r.ok)throw Error('Local video tools could not download. Try again.');let u=URL.createObjectURL(new Blob([await r.arrayBuffer()],{type}));urls.push(u);return u;}
 try{
  onStage('Loading local video tools · first use downloads around 32 MB. Your original stays on this device.');
  await checked(loadLibrary());ffmpeg=new window.FFmpegWASM.FFmpeg();
  await checked(ffmpeg.load({coreURL:await checked(asset('ffmpeg-core.js','text/javascript')),wasmURL:await checked(asset('ffmpeg-core.wasm','application/wasm'))}));
  const write=async(name,blob)=>{if(!(blob instanceof Blob)||!blob.size||blob.size>MAX)throw Error('Choose a valid video under 160 MB.');await checked(ffmpeg.writeFile(name,new Uint8Array(await blob.arrayBuffer())));};
  const run=async(args)=>{const rc=await checked(ffmpeg.exec(args,840000));if(rc!==0)throw Error('The local video could not be processed. Your original and AI result are safe.');};
  const read=async(name,max)=>{const data=await checked(ffmpeg.readFile(name));if(!(data instanceof Uint8Array)||data.length<100||data.length>max||String.fromCharCode(...data.slice(4,8))!=='ftyp')throw Error('The video output exceeds this device’s safe size or could not be saved.');return new Blob([data],{type:'video/mp4'});};
  async function probe(name){try{const rc=await checked(ffmpeg.ffprobe(['-v','error','-select_streams','v:0','-show_entries','stream=avg_frame_rate,width,height:format=duration','-of','json','-o','probe.json',name]));if(rc!==0)return null;const dat=await checked(ffmpeg.readFile('probe.json'));return JSON.parse(new TextDecoder().decode(dat));}catch(e){if(signal?.aborted)throw e;return null;}}
  return await fn({write,run,read,probe});
 }finally{clearTimeout(timeout);signal?.removeEventListener('abort',stop);controller.abort();ffmpeg?.terminate();urls.forEach(u=>URL.revokeObjectURL(u));}
}
async function extract(original,range,{signal,onStage=()=>{}}={}){
 return withEngine(signal,onStage,async e=>{await e.write('original.mp4',original);onStage('Preparing only your selected section. No credits used yet.');await e.run(extractArgs(range));return e.read('section.mp4',MAX_CLIP);});
}
async function replace(original,edited,range,width,height,{signal,onStage=()=>{}}={}){
 return withEngine(signal,onStage,async e=>{
  await e.write('original.mp4',original);await e.write('edited.mp4',edited);
  const probe=await e.probe('original.mp4');const fraction=String(probe?.streams?.[0]?.avg_frame_rate||'30/1').split('/').map(Number);const fps=fraction[0]/fraction[1];
  onStage('Replacing the selected section in your full video on this device. Keep NENE AI visible. No additional credits used.');
  await e.run(mergeArgs(range,width,height,fps));return e.read('full.mp4',MAX);
 });
}
window.NENEAISection=Object.freeze({parseTime,formatTime,validateRange,extractArgs,mergeArgs,extract,replace,preload:loadLibrary,maxBytes:MAX});
})();
