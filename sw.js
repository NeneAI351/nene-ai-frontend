const CACHE = 'nene-ai-shell-v165';
const SHELL_MARKER = 'sw.js?v=95';

const SHELL = [
  './',
  './index.html',
  './workspace.css?v=1', './workspace.js?v=1',
  './premiere.js?v=3', './premium-nav.css?v=1', './creative-showcase.css?v=1',
  './lagos.webp', './amber.webp', './day.webp', './neon.webp', './cub.webp', './smile.webp',
  './vendor/supabase-js-2.117.3.js?v=1',
  './vendor/ffmpeg/ffmpeg.js?v=0.12.15', './vendor/ffmpeg/814.ffmpeg.js',
  './auth-config.js?v=53', './app-api-route.js?v=1',
  './account-setup.js?v=52',
  './terms.html',
  './privacy.html',
  './delete-account.html',
  './privacy-help.html',
  './advertisement-help.html',
  './creation-help.html',
  './privacy-actions.js?v=51',
  './privacy-pages.css?v=50',
  './creation-assistant.css?v=2', './creation-assistant.js?v=3', './nene-still.webp', './nene-wink.webp', './nene-guide-wink.webp?v=1',
  './profile.js?v=64', './profile.css?v=1', './profile-gold.webp',
  './auth.js?v=67', './feedback.js?v=4', './feedback.css?v=3',
  './characters.js?v=53',
  './script-writer.js?v=52',
  './video-editor.js?v=63',
  './lip-sync.js?v=4',
  './translate-subtitles.js?v=4',
  './editor-model.js?v=50',
  './editor-store.js?v=50',
  './editor-mp4.js?v=51',
  './editor-media.js?v=51',
  './editor-billing.js?v=51',
  './video-editor.css?v=50',
  './payment-surface.js?v=1', './paid-access.js?v=59',
  './ad-studio.js?v=63',
  './social-content.js?v=61',
  './prompt-assist.js?v=51', './prompt-helper.css?v=1',
  './storage-api.js?v=1', './normal-download.js?v=2', './video-studio.js?v=85',
  './output-report.js?v=50',
  './story-studio.js?v=78',
  './video-studio.css?v=50',
  './photo-design.js?v=22', './movie-download.js?v=1', './movie-studio.js?v=1', './movie-studio.css?v=1', './movie-studio-cover.webp', './ai-video-section.js?v=2', './ai-video-edit.js?v=8', './ai-video-edit.css?v=3',
  './layout.js?v=68',
  './layout.css?v=56',
  './creative.css?v=4',
  './studio-gold.webp',
  './studio-camera.webp',
  './studio-sunset.webp',
  './director.js?v=63',
  './studio-ui.js?v=53',
  './studio-ui.css?v=50',
  './manifest.webmanifest',
  './brand-logo.svg',
  './brand-mark.svg?v=50',
  './nene-icon-192-v3.png',
  './nene-icon-192-v2.png',
  './nene-icon-512-v3.png',
  './nene-icon-512-v2.png',
  './icon-192.png',
  './icon-512.png'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE)
      .then(cache => cache.addAll(SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(
        keys
          .filter(key => key !== CACHE)
          .map(key => caches.delete(key))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const request = event.request;

  if (request.method !== 'GET' || /\/(cub|smile)\.webm$/.test(request.url)) return;

  const url = new URL(request.url);
  if (/\/showcase-media\/[^/]+\.mp4$/i.test(url.pathname)) return;

  // Never cache NENE AI backend/API traffic.
  if (url.origin !== self.location.origin) return;
  if (url.pathname.includes('/api/')) return;

  const isShell = request.mode === 'navigate' || url.pathname.endsWith('/index.html') || url.pathname.endsWith('/');
  const scope=self.registration?.scope||self.location.origin+'/';
  const ordinaryHome=url.pathname===new URL(scope).pathname;
  const appShell=ordinaryHome||url.pathname===new URL('./index.html',scope).pathname;
  const staticAsset=!isShell&&SHELL.some(path=>!path.endsWith('.html')&&!path.endsWith('.webmanifest')&&new URL(path,scope).href===url.href);
  const offline=()=>new Response('This app file is unavailable offline. Reconnect and refresh NENE AI.',{status:503,headers:{'Content-Type':'text/plain;charset=utf-8'}});
  async function cachedCopy(){
    try{return await caches.match(request)||(isShell?await caches.match('./index.html'):null);}catch(_){return null;}
  }
  async function networkCopy(signal){
    const response=await fetch(request,isShell?{cache:'no-store',...(signal?{signal}:{})}:undefined);
    if(response.ok){
      try{
        const copy=response.clone();
        // A newer HTML shell references a different asset set. Serve it to
        // the browser online, but leave the complete old offline shell intact
        // until its new worker installs. Do not replace the app shell with
        // another document such as Privacy Policy.
        if(!appShell|| (await copy.clone().text()).includes(SHELL_MARKER)){
          const cache=await caches.open(CACHE);
          await cache.put(request,copy);
        }
      }catch(_){/* A cache write must not prevent an online response. */}
    }
    return response;
  }
  event.respondWith((async()=>{
    const cached=await cachedCopy();
    // The URL and cache version pin the exact shipped asset. Repeated opens
    // no longer download every script, stylesheet and picture again.
    if(staticAsset&&cached)return cached;
    const controller=isShell&&cached?new AbortController():null;
    const maxWait=controller?setTimeout(()=>controller.abort(),15000):null;
    const network=networkCopy(controller?.signal).then(response=>response.status>=500&&cached?cached:response).catch(()=>cached||offline()).finally(()=>{if(maxWait!==null)clearTimeout(maxWait);});
    if(!isShell||!cached)return network;
    // Normal app opens use the complete installed public shell without
    // waiting on the website connection. Fetch only for background updates;
    // auth, wallet, payment and other API requests are never cached here.
    event.waitUntil?.(network.then(()=>{}));
    if(ordinaryHome&&!url.search&&request.cache!=='reload'&&request.cache!=='no-cache')return cached;
    // Explicit app refresh still discovers the newest online shell. Other
    // documents retain their previous network-first behavior.
    let timer;
    // Explicit index.html is the recovery redirect; don't serve old cached auth first.
    const wait=ordinaryHome&&!url.search?650:2500;
    try{return await Promise.race([network,new Promise(resolve=>{timer=setTimeout(()=>resolve(cached),wait);})]);}
    finally{clearTimeout(timer);}
  })());
});


