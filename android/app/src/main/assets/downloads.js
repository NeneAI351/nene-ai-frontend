(() => {
  if (window !== top || !window.NeneFiles) return;
  let pending, offset, verifiedResolve, verifiedTimer;
  window.neneSave = (url, name) => {
    if (pending || !/^(blob:https:\/\/neneai\.app\/|https:\/\/|data:)/.test(url)) return false;
    offset = 0;
    // Start reading now, before the editor revokes the temporary URL.
    pending = fetch(url).then(r => r.ok ? r.blob() : null).catch(() => null);
    NeneFiles.postMessage('save:' + (name || 'NENE-AI-download'));
    return true;
  };
  window.neneSaveVerified = async (url, name) => {
    // The explicit video download passes an already fetched authenticated blob.
    // No provider link, password or filesystem handle crosses this interface.
    if (pending || !url.startsWith('blob:https://neneai.app/') || !crypto.subtle || !crypto.randomUUID) return {status:'failed'};
    offset=0;
    pending=fetch(url).then(r=>r.ok?r.blob():null).catch(()=>null);
    try {
      const file=await pending;
      const mime=file?.type?.split(';')[0];
      if (!file?.size || file.size>160*1024*1024 || !['video/mp4','video/webm','image/jpeg','image/png','image/webp'].includes(mime) || (mime.startsWith('image/') && file.size>20*1024*1024)) throw Error();
      const hash=await crypto.subtle.digest('SHA-256',await file.arrayBuffer());
      const request={id:crypto.randomUUID(),name,mime,size:file.size,sha256:[...new Uint8Array(hash)].map(b=>b.toString(16).padStart(2,'0')).join('')};
      return await new Promise(resolve=>{
        verifiedResolve=result=>{
          const valid=result?.status==='saved' && result.id===request.id && result.size===request.size && result.sha256===request.sha256;
          resolve(valid?result:{status:result?.status==='cancelled'?'cancelled':'failed'});
        };
        verifiedTimer=setTimeout(()=>{const finish=verifiedResolve;verifiedResolve=null;finish?.({status:'failed'});},180000);
        try { NeneFiles.postMessage('savev2:'+JSON.stringify(request)); } catch { clearTimeout(verifiedTimer);verifiedResolve=null;pending=null;resolve({status:'failed'}); }
      });
    } catch { pending=null;return {status:'failed'}; }
  };
  NeneFiles.onmessage = async ({data}) => {
    if (typeof data==='string' && data.startsWith('verified-result:')) {
      let result;try{result=JSON.parse(data.slice(16));}catch{result={status:'failed'};}
      clearTimeout(verifiedTimer);const finish=verifiedResolve;verifiedResolve=null;pending=null;finish?.(result);return;
    }
    if (data === 'stop') { pending = null; return; }
    if (!pending || data !== 'next') return;
    try {
      const file = await pending;
      if (!file || !file.size) throw Error();
      if (offset >= file.size) return NeneFiles.postMessage('done');
      const bytes = new Uint8Array(await file.slice(offset, offset+98304).arrayBuffer());
      let part = '';
      for (let i=0;i<bytes.length;i+=8192) part += String.fromCharCode(...bytes.subarray(i,i+8192));
      offset += bytes.length;
      NeneFiles.postMessage('part:' + btoa(part));
    } catch { NeneFiles.postMessage('error'); }
  };
  function intercept(event, anchor) {
    if (!anchor || !(anchor.hasAttribute('download') || anchor.href.startsWith('blob:') ||
        (anchor.target === '_blank' && /download/i.test(anchor.textContent)))) return false;
    const name = anchor.download || new URL(anchor.href).pathname.split('/').pop();
    if (!window.neneSave(anchor.href,name)) return false;
    if (event) event.preventDefault();
    return true;
  }
  document.addEventListener('click', e => intercept(e,e.target.closest?.('a[href]')),true);
  const click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function() {
    if (!intercept(null,this)) click.call(this);
  };
})();
