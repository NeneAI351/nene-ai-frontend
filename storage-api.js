/* Authenticated, owner-bound storage calls; no automatic retries of writes. */
(() => {
 'use strict';
 const paths=/^\/api\/(storage\/(status|intents|device-only|cancel-expiry|pin|backups|restore-ticket|restore\/[0-9a-f-]{36})|cloud-backup\/(availability|checkout|verify))$/i;
 async function same(owner){if(!owner||await window.neneAuthGetUserId?.()!==owner)throw Error('Account changed. Reopen storage.');}
 async function request(owner,path,{method='GET',body,stream=false}={}){
  if(!paths.test(path)||!['GET','POST'].includes(method))throw Error('Invalid storage request.');
  await same(owner);
  const base=new URL(window.NENE_DIRECTOR_CONFIG?.backendUrl||'');if(base.protocol!=='https:'||base.username||base.password)throw Error('Secure account connection unavailable.');
  const token=await window.neneAuthGetAccessToken?.();await same(owner);if(!token)throw Error('Sign in to change your online storage.');
  let subject;try{subject=JSON.parse(atob(token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/'))).sub;}catch(_){}
  if(subject!==owner)throw Error('Account changed. Reopen storage.');
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),stream?120000:15000);
  try{
   const response=await fetch(base.href.replace(/\/$/,'')+path,{method,cache:'no-store',credentials:'omit',redirect:'error',signal:controller.signal,headers:{Authorization:'Bearer '+token,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
   await same(owner);
   if(!response.ok){let detail;try{detail=(await response.json()).detail;}catch(_){}throw Error(typeof detail==='string'?detail:'Storage could not be reached. No new action was confirmed.');}
   if(stream)return {response,close:()=>clearTimeout(timer),abort:()=>controller.abort()};
   const result=await response.json();await same(owner);return result;
  }catch(e){clearTimeout(timer);throw e;}finally{if(!stream)clearTimeout(timer);}
 }
 window.NENEStorageApi=Object.freeze({request});
})();
