/* Optional four-day recovery after an explicitly verified ordinary download.
   No generation, wallet, upload, or deletion action. */
(() => {
 'use strict';
 const policy='download-only-4d-v1', max=160*1024*1024, uuid=/^[a-f0-9-]{36}$/i, sha=/^[a-f0-9]{64}$/;
 const format={'video/mp4':'mp4','video/webm':'webm','image/jpeg':'jpg','image/png':'png','image/webp':'webp'};
 const mediaType=(kind,mime)=>kind==='photo'?mime.startsWith('image/')&&!!format[mime]:mime.startsWith('video/')&&!!format[mime];
 const sizeLimit=kind=>kind==='photo'?20*1024*1024:max;
 const label=kind=>kind==='photo'?'photo':kind==='story'?'film':'video';
 const intentsCache=new Map();window.addEventListener('nene-auth-changed',()=>intentsCache.clear());
 async function same(owner){return owner && owner===await window.neneAuthGetUserId?.();}
 async function enabled(owner){
  if(!window.NENEStorageApi||!await same(owner))return false;
  try{const info=await window.NENEStorageApi.request(owner,'/api/storage/status');return info.device_retention_enabled===true&&info.recovery_days===4;}catch(_){return false;}
 }
 function drawRecovery({owner,id,kind,status,record}){
  if(!status.isConnected)return;
  const old=status.nextElementSibling;
  if(old?.dataset.neneRecovery==='1')old.remove();
  if(!record||!['scheduled','blocked','purged'].includes(record.state))return;
  const panel=document.createElement('div');panel.dataset.neneRecovery='1';
  const message=document.createElement('p');message.className='subtitle';
  if(record.state==='purged'){message.textContent='Online recovery ended. Your downloaded phone file remains.';panel.append(message);status.after(panel);return;}
  message.textContent=record.state==='blocked'?'Online copy protected. No file was removed.':'Online recovery until '+new Date(record.delete_after).toLocaleString()+'.';
  const cancel=document.createElement('button');cancel.type='button';cancel.className='btn';cancel.textContent='Keep online copy';
  cancel.onclick=async()=>{try{
   if(!await same(owner))return;
   const r=await window.NENEStorageApi.request(owner,'/api/storage/cancel-expiry',{method:'POST',body:{kind,creation_id:id}});
   intentsCache.delete(owner);
   if(await same(owner)&&r.state==='cancelled'){message.textContent='Online copy kept. Your download is unchanged.';cancel.remove();}
  }catch(_){message.textContent='Could not cancel online recovery. Reconnect and try again.';}};
  panel.append(message,cancel);status.after(panel);
 }
 async function restoreStatus({owner,id,kind='video',status}){
  if(!status.isConnected||!await same(owner)||!window.NENEStorageApi)return;
  let cached=intentsCache.get(owner);
  if(!cached||Date.now()-cached.at>15000){
   const task=(async()=>{if(!await enabled(owner))return [];const data=await window.NENEStorageApi.request(owner,'/api/storage/intents');return Array.isArray(data.items)?data.items:[];})().catch(()=>[]);
   cached={at:Date.now(),task};intentsCache.set(owner,cached);
  }
  const items=await cached.task;
  if(intentsCache.get(owner)!==cached||!status.isConnected||!await same(owner))return;
  const record=items.find(r=>r.creation_id===id&&r.kind===kind);
  if(record)drawRecovery({owner,id,kind,status,record});
 }
 async function schedule(owner,id,receipt,status,kind="video"){
  if(!['video','story','photo'].includes(kind)||!await same(owner)||!uuid.test(id)||!uuid.test(receipt.id)||!sha.test(receipt.sha256)||!(receipt.size>0&&receipt.size<=sizeLimit(kind))||!['android_verified_download','user_reopened_download'].includes(receipt.save_method))return false;
  if(!await enabled(owner)||!await same(owner))return false;
  try{const check=await window.NENEStorageApi.request(owner,'/api/storage/eligible/'+kind+'/'+id);if(check.eligible!==true||!await same(owner))return false;}catch(_){return false;}
  if(!window.confirm('Your file is safely downloaded. Keep the online copy for only four days? After that, NENE AI may remove its online copy. Your phone file will not be deleted. Choose Cancel to keep the online copy.'))return false;
  if(!await same(owner))return false;
  try{
   const data=await window.NENEStorageApi.request(owner,'/api/storage/device-only',{method:'POST',body:{kind,creation_id:id,size:receipt.size,sha256:receipt.sha256,consent:true,policy_version:policy,download_receipt_id:receipt.id,save_method:receipt.save_method}});
   if(!await same(owner)||!status.isConnected)return true;
   if(data.delete_after && ['scheduled','blocked'].includes(data.state)){
    status.textContent='Saved to your device. Online recovery until '+new Date(data.delete_after).toLocaleString()+'.';
    intentsCache.delete(owner);drawRecovery({owner,id,kind,status,record:data});
   }
   return true;
  }catch(_){if(await same(owner)&&status.isConnected)status.textContent='Your file is downloaded. Online expiry was not confirmed; your phone file is unchanged.';return false;}
 }
 async function verifiedAndroid({owner,id,blob,url,filename,status,kind='video',retention=true}){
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
  if(retention)await schedule(owner,id,{...result,save_method:'android_verified_download'},status,kind);
  return true;
 }
 async function offerBrowserVerification({owner,id,blob,status,kind='video'}){
  if(!['video','story','photo'].includes(kind)||blob.size>sizeLimit(kind)||!crypto.subtle||!crypto.randomUUID||!await enabled(owner)||!status.isConnected||!await same(owner))return;
  const hash=async f=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',await f.arrayBuffer()))].map(x=>x.toString(16).padStart(2,'0')).join('');
  const button=document.createElement('button');button.type='button';button.className='btn';button.textContent='Confirm saved download (optional)';
  const picker=document.createElement('input');picker.type='file';picker.accept=kind==='photo'?'image/jpeg,image/png,image/webp':'video/mp4,video/webm';picker.hidden=true;
  button.onclick=()=>picker.click();
  picker.onchange=async()=>{
   const file=picker.files?.[0];if(!file||!await same(owner))return;
   button.disabled=true;
   try{
    if(file.size!==blob.size||await hash(file)!==await hash(blob))throw Error();
    await schedule(owner,id,{id:crypto.randomUUID(),size:file.size,sha256:await hash(file),save_method:'user_reopened_download'},status,kind);
   }catch(_){if(await same(owner))status.textContent='Selected file could not be verified. Your online copy remains.';}
   finally{button.disabled=false;picker.value='';}
  };
  status.after(button,picker);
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
  void offerBrowserVerification({owner,id,kind,blob,status});
 }
 function button(spec){
  const box=document.createElement('div'),b=document.createElement('button'),status=document.createElement('p');
  b.type='button';b.className='btn gold';b.textContent='Download '+label(spec.kind);
  status.className='subtitle';status.setAttribute('role','status');box.append(b,status);
  b.onclick=async()=>{if(b.disabled)return;b.disabled=true;try{await normalMedia({...spec,status});}catch(_){if(status.isConnected&&await same(spec.owner))status.textContent='Could not download. Try again without generating another file.';}finally{b.disabled=false;}};
  queueMicrotask(()=>void restoreStatus({...spec,status}));
  return box;
 }
 window.NENENormalDownload=Object.freeze({verifiedAndroid,offerBrowserVerification,normalMedia,button,restoreStatus});
})();
