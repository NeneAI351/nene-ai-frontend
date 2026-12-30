/* Ordinary verified media downloads only. No generation, wallet or online expiry. */
(() => {
 'use strict';
 const max=160*1024*1024, uuid=/^[a-f0-9-]{36}$/i, sha=/^[a-f0-9]{64}$/;
 const format={'video/mp4':'mp4','video/webm':'webm','image/jpeg':'jpg','image/png':'png','image/webp':'webp'};
 const mediaType=(kind,mime)=>kind==='photo'?mime.startsWith('image/')&&!!format[mime]:mime.startsWith('video/')&&!!format[mime];
 const sizeLimit=kind=>kind==='photo'?20*1024*1024:max;
 const label=kind=>kind==='photo'?'photo':kind==='story'?'film':'video';
 async function same(owner){return owner && owner===await window.neneAuthGetUserId?.();}
 async function verifiedAndroid({owner,id,blob,url,filename,status,kind='video'}){
  if(typeof window.neneSaveVerified!=='function'||blob.size>sizeLimit(kind))return false;
  if(!await same(owner))return true;
  const result=await window.neneSaveVerified(url,filename);
  if(!await same(owner)||!status.isConnected)return true;
  if(result.status!=='saved'||result.size!==blob.size||!sha.test(result.sha256)||!uuid.test(result.id)){
   status.textContent=result.status==='cancelled'?'Download cancelled. Your online copy remains.':'Download could not be confirmed. Try again. Your online copy remains.';
   return true;
  }
  const location=result.location==='gallery-pictures'?'Gallery → NENE AI (or Files → Pictures → NENE AI)':
   result.location==='gallery-videos'?'Gallery → NENE AI (or Files → Movies → NENE AI)':
   result.location==='Downloads'?'Files → Downloads':'the folder you selected';
  status.textContent='Download complete. Find your '+label(kind)+' in '+location+'.';
  return true;
 }
 async function normalMedia({owner,id,kind='video',getUrl,status}){
  if(!await same(owner))throw Error('Account changed.');
  status.textContent='Preparing your '+label(kind)+' download…';
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),180000);
  let blob;
  try{
   for(let attempt=0;attempt<2;attempt++){
    if(!await same(owner)||!status.isConnected)return;
    const url=new URL(await getUrl());if(url.protocol!=='https:'||url.username||url.password)throw Error('Invalid private download link.');
    const response=await fetch(url.href,{cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal:controller.signal});
    if(!response.ok){if(attempt===0&&[400,401,403].includes(response.status))continue;throw Error('Download failed. Try again.');}
    if(response.status!==200)throw Error('Incomplete media response.');
    blob=await response.blob();
    const length=Number(response.headers.get('content-length'));
    if(!blob.size||!mediaType(kind,blob.type.split(';')[0])||(length>0&&blob.size!==length))throw Error('Incomplete media response.');
    break;
   }
  }finally{clearTimeout(timer);}
  if(!blob||!await same(owner)||!status.isConnected)return;
  const filename='NENE-AI-'+id+'.'+format[blob.type.split(';')[0]];
  const url=URL.createObjectURL(blob);
  if(typeof window.neneSaveVerified==='function'&&blob.size<=sizeLimit(kind)){
   try{await verifiedAndroid({owner,id,kind,blob,url,filename,status});}finally{URL.revokeObjectURL(url);}
   return;
  }
  if(typeof window.neneSave==='function'){
   const accepted=window.neneSave(url,filename);
   status.textContent=accepted?'Choose Downloads or another folder, then tap Save. Find the file in Files.':'Finish or cancel the other download, then retry.';
   if(accepted)setTimeout(()=>URL.revokeObjectURL(url),60000);else URL.revokeObjectURL(url);
   return;
  }
  const link=document.createElement('a');link.href=url;link.download=filename;status.after(link);
  try{link.click();}finally{link.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);}
  status.textContent='Download started. Check Files → Downloads on your device.';
 }
 function button(spec){
  const box=document.createElement('div'),b=document.createElement('button'),status=document.createElement('p');
  b.type='button';b.className='btn gold';b.textContent='Download '+label(spec.kind);
  status.className='subtitle';status.setAttribute('role','status');box.append(b,status);
  b.onclick=async()=>{if(b.disabled)return;b.disabled=true;try{await normalMedia({...spec,status});}catch(_){if(status.isConnected&&await same(spec.owner))status.textContent='Could not download. Try again without generating another file.';}finally{b.disabled=false;}};
  return box;
 }
 window.NENENormalDownload=Object.freeze({verifiedAndroid,normalMedia,button});
})();
