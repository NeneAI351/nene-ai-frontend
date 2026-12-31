// Independent long-movie adapter. Never changes neneSave or neneSaveVerified.
(() => {
  if (window!==top || !window.NeneMovieFiles || !crypto.subtle || !crypto.randomUUID) return;
  const FRAME=96*1024, MAX_CHUNK=8*1024*1024;
  const pending=new Map();
  let active=null,busy=false,cancelling=false;
  const digest=async bytes=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))]
    .map(b=>b.toString(16).padStart(2,'0')).join('');
  const fail=()=>({status:'failed'});
  function call(method,args,timeout=120000) {
    return new Promise(resolve=>{
      const id=crypto.randomUUID();
      const timer=setTimeout(()=>{if(pending.delete(id))resolve(fail());},timeout);
      pending.set(id,{timer,resolve});
      try { NeneMovieFiles.postMessage(JSON.stringify({id,method,args})); }
      catch { clearTimeout(timer);pending.delete(id);resolve(fail()); }
    });
  }
  NeneMovieFiles.onmessage=({data})=>{
    try {
      const receipt=JSON.parse(data),entry=pending.get(receipt.id);
      if(!entry)return;
      const {timer,resolve}=entry; pending.delete(receipt.id); clearTimeout(timer); resolve(receipt);
    }catch{}
  };
  const ownerFields=()=>({owner_id:active.owner_id,movie_id:active.movie_id,resume_key:active.resume_key});
  const serialize=fn=>async args=>{
    if(busy||cancelling)return fail(); busy=true;
    try{return await fn(args);}catch{return fail();}finally{busy=false;}
  };
  async function cancel(method,state) {
    if(!active)return {status:state};
    cancelling=true;
    try{
      const receipt=await call(method,ownerFields());
      if(receipt.status===state)active=null;
      return receipt;
    }finally{cancelling=false;}
  }
  window.NENEMovieNativeDownload=Object.freeze({
    begin:serialize(async manifest=>{
      if(active||!manifest||!Number.isSafeInteger(manifest.size_bytes)||
        !/^[a-f0-9]{32,64}$/.test(manifest.resume_key||'')||
        !/^[a-f0-9]{64}$/.test(manifest.sha256||''))return fail();
      const {owner_id,movie_id,resume_key,filename,size_bytes,sha256}=manifest;
      const fields={owner_id,movie_id,resume_key,filename,size_bytes,sha256};
      const receipt=await call('begin',fields);
      if(receipt.status==='ready'&&Number.isSafeInteger(receipt.offset)&&receipt.offset>=0&&receipt.offset<=size_bytes){
        active={...fields,offset:receipt.offset};return receipt;
      }
      return fail();
    }),
    append:serialize(async ({offset,sha256,bytes}={})=>{
      if(!active||!ArrayBuffer.isView(bytes)||bytes.BYTES_PER_ELEMENT!==1||!bytes.length||
        bytes.length>MAX_CHUNK||offset!==active.offset||offset+bytes.length>active.size_bytes||
        await digest(bytes)!==sha256)return fail();
      for(let index=0;index<bytes.length;index+=FRAME){
        const part=bytes.subarray(index,index+FRAME);let binary='';
        for(let i=0;i<part.length;i+=8192)binary+=String.fromCharCode(...part.subarray(i,i+8192));
        const receipt=await call('append',{...ownerFields(),offset:active.offset,sha256:await digest(part),bytes:btoa(binary)});
        if(cancelling||!active||receipt.status!=='ready'||receipt.offset!==active.offset+part.length)return fail();
        active.offset=receipt.offset;
      }
      return {status:'ready',offset:active.offset};
    }),
    finish:serialize(async ({sha256,size_bytes}={})=>{
      if(!active||active.sha256!==sha256||active.size_bytes!==size_bytes||active.offset!==size_bytes)return fail();
      const receipt=await call('finish',{...ownerFields(),sha256,size_bytes},30*60*1000);
      if(!cancelling&&receipt.status==='saved'&&receipt.sha256===sha256&&receipt.size_bytes===size_bytes&&
        ['gallery-videos','selected-folder'].includes(receipt.location)){
        active=null;return receipt;
      }
      return receipt.status==='cancelled'?receipt:fail();
    }),
    pause:()=>cancel('pause','paused'),
    abort:()=>cancel('abort','aborted')
  });
})();
