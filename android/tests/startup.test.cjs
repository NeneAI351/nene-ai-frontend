const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const source=path.resolve(__dirname,'../app/src/main');
const root=path.join(source,'assets/startup');
const content=fs.readFileSync(path.join(root,'manifest.tsv'),'utf8').trim().split('\n').map(line=>line.split('\t'));
const manifest=new Map(content);
const activity=fs.readFileSync(path.join(source,'java/com/neneai/app/MainActivity.java'),'utf8');
const helper=fs.readFileSync(path.join(source,'java/com/neneai/app/StartupShell.java'),'utf8');
test('offline startup contains the coherent, versioned public home and its full entry scripts',()=>{
 assert.equal(manifest.get('/'),'index.html');assert.equal(manifest.get('/index.html'),'index.html');
 const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
 assert.match(html,/sw\.js\?v=90/);
 for(const m of html.matchAll(/<script\b[^>]*\bsrc="\.\/([^"]+)"/gi)){
   assert.ok(manifest.has('/'+m[1]),'missing script '+m[1]);
 }
 for(const m of html.matchAll(/<link\b[^>]*\brel="stylesheet"[^>]*\bhref="\.\/([^"]+)"/gi)){
   assert.ok(manifest.has('/'+m[1]),'missing stylesheet '+m[1]);
 }
 for(const [route,file] of manifest){
   assert.ok(route.startsWith('/')&&!file.includes('..'));
   assert.ok(fs.statSync(path.join(root,file)).size>0,file);
 }
});
test('native fallback is public-only; no checkout, API or verification callback is bundled',()=>{
 for(const k of manifest.keys()){
   assert.ok(!k.startsWith('/api/'));assert.ok(!/\/(credits|payment-test|payment-live-check)\.html/.test(k));
   assert.ok(!/[?&](code|token|reference|trxref)=/.test(k));
 }
 assert.match(helper,/"GET"\.equals\(request\.getMethod\(\)\)/);
 assert.match(helper,/!MainActivity\.internal\(uri\)/);
 assert.match(helper,/request\.isForMainFrame\(\)&&!plainHome\(uri\)/);
 assert.match(helper,/uri\.getEncodedQuery\(\)==null/);
 assert.match(helper,/Cache-Control","no-store"/);
 assert.match(activity,/s\.setMixedContentMode\(WebSettings\.MIXED_CONTENT_NEVER_ALLOW\)/);
 assert.match(activity,/s\.setAllowFileAccess\(false\)/);
 assert.match(activity,/ordinaryLaunch=!valid/);
});
test('mainframe errors retry bundled home once and network update is not pinned forever',()=>{
 assert.match(activity,/ordinaryLaunch && StartupShell\.plainHome\(failedUri\) && !fallbackAttempted/);
 assert.match(activity,/useBundledShell=true/);
 assert.match(activity,/web\.loadUrl\(HOME\)/);
 assert.match(activity,/navigator\.serviceWorker\.controller/);
 assert.match(activity,/putBoolean\(CACHED_SHELL,true\)/);
 assert.match(activity,/useBundledShell=false/);
});

test('AI Video Edit is present in the bundled startup and uses the exact eligible wallet field',()=>{
 const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
 assert.match(html,/ai-video-edit\.js\?v=6/);
 assert.equal(manifest.get('/ai-video-edit.js?v=6'),'ai-video-edit.js');
 assert.equal(manifest.get('/photo-design.js?v=19'),'photo-design.js');
 assert.equal(manifest.get('/ai-video-section.js?v=2'),'ai-video-section.js');
 assert.equal(manifest.get('/ai-video-edit.css?v=3'),'ai-video-edit.css');
 const menu=fs.readFileSync(path.join(root,'photo-design.js'),'utf8');
 const edit=fs.readFileSync(path.join(root,'ai-video-edit.js'),'utf8');
 assert.match(menu,/Edit video with AI/);
 assert.match(edit,/AI Video Edit credits:/);
 assert.match(edit,/ai_video_edit_available_credits/);
 assert.match(edit,/savedGuide/);
 assert.equal(manifest.get('/creation-assistant.js?v=3'),'creation-assistant.js');
 assert.equal(manifest.get('/creation-assistant.css?v=2'),'creation-assistant.css');
 assert.equal(manifest.get('/nene-guide-wink.webp?v=1'),'nene-guide-wink.webp');
 assert.equal(manifest.get('/feedback.js?v=3'),'feedback.js');
 assert.equal(manifest.get('/auth.js?v=66'),'auth.js');
 assert.match(html,/id="neneAssistantHeader"/);
 assert.match(fs.readFileSync(path.join(root,'feedback.js'),'utf8'),/openAssistant/);
 assert.match(fs.readFileSync(path.join(root,'creation-assistant.js'),'utf8'),/neneCreationRecovery/);
});

test('pinned editor wrapper and worker are available from Android, even with the online or older cached shell',()=>{
 const wrapper='vendor/ffmpeg/ffmpeg.js';
 assert.equal(manifest.get('/'+wrapper),wrapper);
 assert.equal(manifest.get('/'+wrapper+'?v=0.12.15'),wrapper);
 assert.equal(manifest.get('/vendor/ffmpeg/814.ffmpeg.js'),'vendor/ffmpeg/814.ffmpeg.js');
 const fn=helper.slice(helper.indexOf('WebResourceResponse respondEditTool('),helper.indexOf('private static String mime'));
 assert.match(fn,/request.isForMainFrame\(\)/);
 assert.match(fn,/"GET"\.equals\(request.getMethod\(\)\)/);
 assert.match(fn,/!MainActivity.internal\(uri\)/);
 assert.match(fn,/"v=0.12.15".equals\(query\)/);
 assert.match(fn,/if \(!wrapper && !worker\) return null/);
 assert.match(activity,/setServiceWorkerClient/);
 assert.match(activity,/editAssets.respondEditTool\(request\)/);
 assert.match(activity,/startupShell.respondEditTool\(request\)/);
 assert.match(fs.readFileSync(path.join(root,'ai-video-section.js'),'utf8'),/loadWrapper\('vendor\/ffmpeg\/ffmpeg.js\?v=0.12.15'\)/);
});

test('outdated screen recovery is only one bounded normal-launch refresh and preserves user storage',()=>{
 const freshness=fs.readFileSync(path.join(source,'java/com/neneai/app/StartupScreen.java'),'utf8');
 const vm=require('node:vm');
 const script=freshness.split('PUBLIC_VERSION_CHECK =')[1].split(';\n}')[0].match(/"(?:[^"\\]|\\.)*"/g).map(x=>JSON.parse(x)).join('');
 function run(url,versions,functions=true){
  const location=new URL(url);const window=functions?{neneCreationRecovery(){},neneOpenAiVideoEdit(){},neneOpenMediaEditing(){},neneFeedback:{openAssistant(){}}}:{};
  const document={scripts:Object.entries(versions).map(([name,v])=>({src:location.origin+'/'+name+'?v='+v}))};
  return vm.runInNewContext(script,{window,document,location,URL});
 }
 const old={'photo-design.js':18},previous={'photo-design.js':19,'ai-video-edit.js':5,'ai-video-section.js':2,'creation-assistant.js':2,'video-editor.js':62,'video-studio.js':82,'lip-sync.js':3,'auth.js':65,'feedback.js':2},current={'photo-design.js':19,'ai-video-edit.js':6,'ai-video-section.js':2,'creation-assistant.js':3,'video-editor.js':63,'video-studio.js':83,'lip-sync.js':4,'auth.js':66,'feedback.js':3},newer=Object.fromEntries(Object.entries(current).map(([k,v])=>[k,v+1]));
 assert.equal(run('https://neneai.app/',previous),'outdated');
 assert.equal(run('https://neneai.app/',{...current,'creation-assistant.js':2}),'outdated');
 assert.equal(run('https://neneai.app/',{...current,'feedback.js':2}),'outdated');
 assert.equal(run('https://neneai.app/',old),'outdated');
 assert.equal(run('https://neneai.app/',current),'current');
 assert.equal(run('https://neneai.app/',newer),'current');
 assert.equal(run('https://neneai.app/',current,false),'outdated');
 assert.equal(run('https://neneai.app/?code=auth',old),'skip');
 assert.equal(run('https://neneai.app/#access_token=test',old),'skip');
 assert.equal(run('https://neneai.app/privacy.html',old),'skip');
 assert.equal(run('https://example.test/',old),'skip');
 const refresh=activity.slice(activity.indexOf('private void verifyStartupScreen('),activity.indexOf('private void probeCachedShell('));
 assert.match(refresh,/!ordinaryLaunch/);
 assert.match(refresh,/!initialScreenRefreshed/);
 assert.match(refresh,/loadDataWithBaseURL\(HOME,publicHtml,"text\/html","UTF-8",HOME\)/);
 assert.match(refresh,/resolved.compareAndSet\(false,true\)/);
 assert.match(refresh,/clearAfterLoad=true/);
 assert.doesNotMatch(refresh,/clearCache\(|deleteAllData\(|removeAllCookies\(|localStorage\.clear\(|indexedDB\.deleteDatabase\(|caches\.delete\(/);
 assert.match(helper,/context.getAssets\(\).open\(PREFIX\+"index.html"\)/);
});
