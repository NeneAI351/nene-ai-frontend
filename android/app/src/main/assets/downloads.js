(() => {
  if (window !== top || !window.NeneFiles) return;
  let pending, offset;
  window.neneSave = (url, name) => {
    if (pending || !/^(blob:https:\/\/neneai\.app\/|https:\/\/|data:)/.test(url)) return false;
    offset = 0;
    // Start reading now, before the editor revokes the temporary URL.
    pending = fetch(url).then(r => r.ok ? r.blob() : null).catch(() => null);
    NeneFiles.postMessage('save:' + (name || 'NENE-AI-download'));
    return true;
  };
  NeneFiles.onmessage = async ({data}) => {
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
