const assert=require('node:assert/strict');
const fs=require('node:fs');
const {JSDOM}=require('jsdom');
const html=fs.readFileSync('index.html','utf8');
const source=fs.readFileSync('layout.js','utf8');
const dom=new JSDOM(html,{url:'https://neneai351.github.io/nene-ai-frontend/',runScripts:'outside-only'});
const w=dom.window;
w.alert=()=>{};w.fetch=async()=>({ok:false});w.scrollTo=()=>{};
const projects=Array.from({length:5},(_,i)=>({id:'project-'+i,name:i===4?'<img src=x onerror=alert(1)>':'Project '+i,type:'Creative',status:'Draft',updatedAt:`2026-10-${10+i}T10:00:00Z`}));
w.localStorage.setItem('nene_ai_projects_v1',JSON.stringify(projects));
const inline=[...w.document.querySelectorAll('script:not([src])')].map(t=>t.textContent).join('\n');w.eval(inline+'\nprojects='+JSON.stringify(projects)+';renderHome();');w.eval(source);
assert.equal(w.document.querySelector('.hero .studio-shortcut'),null,'Welcome section does not repeat the Studio shortcut');
assert.equal(w.document.querySelectorAll(".shortcuts button").length,4);assert.ok(w.document.querySelector(".comparison input[type=range]"));
assert.equal(w.document.getElementById('neneProductCompleteness'),null,'No prototype control panel below the app');
assert.equal(w.document.getElementById('neneBackendPanel'),null,'No developer connection form in the customer page');
assert.equal(w.document.querySelectorAll('.recent-projects .creation').length,2,'Home shows two recent projects');
assert.ok(w.document.querySelector('.recent-projects').textContent.includes('<img src=x onerror=alert(1)>'));
assert.equal(w.document.querySelector('.recent-projects img'),null,'Project names must render as text');
let selectedProject;w.openProject=id=>{selectedProject=id;};w.document.querySelector('.project-open').click();assert.equal(selectedProject,'project-4');
let routed;w.openFeature=key=>{routed=key;};
w.renderCreateHub();assert.equal(w.document.querySelectorAll(".tool-directory button").length,16);
const search=w.document.querySelector(".tool-directory input");search.value="picture";search.dispatchEvent(new w.Event("input"));assert.equal(w.document.querySelector(".tool-directory button:not([hidden])").dataset.studioTool,"photo-design");
// Check the standalone carousel separately from the new directory.
w.document.getElementById("screen").innerHTML=w.studioSectionMarkup();w.neneMountStudioSections();
const track=w.document.querySelector('.studio-track');
const pages=[...track.querySelectorAll('.studio-page')];
assert.deepEqual(pages.map(page=>page.querySelectorAll('[data-studio-tool]').length),[4,4,2]);
assert.equal(new Set([...track.querySelectorAll('[data-studio-tool]')].map(x=>x.dataset.studioTool)).size,10);
assert.ok(track.getAttribute('aria-label').includes('Swipe'));
Object.defineProperty(track,'clientWidth',{value:360});
track.scrollTo=({left})=>{track.scrollLeft=left;track.dispatchEvent(new w.Event('scroll'));};
const controls=w.document.querySelector('.studio-controls');
const previous=controls.querySelector('[aria-label="Previous AI Studio page"]');
const next=controls.querySelector('[aria-label="Next AI Studio page"]');
assert.equal(previous.disabled,true);next.click();
assert.equal(controls.querySelector('.studio-page-status').textContent,'2 / 3');
assert.equal(previous.disabled,false);next.click();assert.equal(next.disabled,true);
assert.equal(controls.querySelector('.studio-page-status').textContent,'3 / 3');
controls.querySelector('[aria-label="Show AI Studio page 1 of 3"]').click();assert.equal(previous.disabled,true);
track.scrollLeft=348;track.dispatchEvent(new w.Event('scroll'));assert.equal(controls.querySelector('.studio-page-status').textContent,'2 / 3','Native swiping updates the indicator');
track.dispatchEvent(new w.KeyboardEvent('keydown',{key:'End',bubbles:true,cancelable:true}));assert.equal(next.disabled,true,'Keyboard can reach the final page');
pages[2].querySelector('[data-studio-tool="formats"]').click();assert.equal(routed,'formats');
pages[0].querySelector('[data-studio-tool="photo-design"]').click();assert.equal(routed,'photo-design');
w.neneOpenStudio();assert.equal(w.document.querySelectorAll('.studio-all-grid [data-studio-tool]').length,10);

// Render the Studio grid with production styles in Chrome on the hosted runner.
if (process.env.GITHUB_ACTIONS === 'true' && process.platform === 'linux') {
 const path = require('node:path');
 const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(),'studio-'));
 try {
  const styles = [...w.document.querySelectorAll('style,link[rel=stylesheet]')].map(el =>
   el.tagName==='STYLE' ? el.textContent : fs.readFileSync(el.getAttribute('href').split('?')[0],'utf8')
  ).join('\n');
  const grid = w.document.querySelector('.studio-all-grid').outerHTML;
  const file = path.join(dir,'grid.html');
  fs.writeFileSync(file, '<!doctype html><style>'+styles+'</style>'+[360,412].map(width=>
   '<div style="width:'+width+'px;padding:16px;box-sizing:border-box">'+grid+'</div>'
  ).join('')+'<script>document.body.dataset.fit=[...document.querySelectorAll(".studio-all-grid, .tool-mini")].every(el=>el.clientWidth>0 && el.scrollWidth<=el.clientWidth+1)</script>');
  const out = require('node:child_process').execFileSync('google-chrome',
   ['--headless','--no-sandbox','--disable-gpu','--user-data-dir='+path.join(dir,'profile'),'--dump-dom','file://'+file],
   {encoding:'utf8',timeout:30000,stdio:['ignore','pipe','pipe']});
  assert.ok(out.includes('data-fit="true"'),'Studio cards must fit at phone widths');
 } finally { fs.rmSync(dir,{recursive:true,force:true}); }
}

w.document.querySelector('[data-studio-tool="voice"]').click();assert.equal(routed,'voice');
w.document.querySelector('[aria-label="Back to Home"]').click();assert.ok(w.document.querySelector(".premiere"));
w.renderCreateHub();assert.ok(w.document.querySelector(".tool-directory"));
(async()=>{
 let entered=0,exited=0;
 w.document.documentElement.requestFullscreen=async()=>{entered++;Object.defineProperty(w.document,'fullscreenElement',{configurable:true,value:w.document.documentElement});};
 w.document.exitFullscreen=async()=>{exited++;Object.defineProperty(w.document,'fullscreenElement',{configurable:true,value:null});};
 const button=w.document.getElementById('neneFullscreenButton');
 await button.onclick();assert.equal(entered,1);assert.equal(button.getAttribute('aria-label'),'Exit full screen');
 await button.onclick();assert.equal(exited,1);assert.equal(button.getAttribute('aria-label'),'Enter full screen');
 let hint;w.toast=message=>{hint=message;};w.document.documentElement.requestFullscreen=async()=>{throw new Error('unsupported');};
 await button.onclick();assert.match(hint,/home screen/,'Unsupported fullscreen offers a safe fallback');
 dom.window.close();
 console.log('Layout verified: up to four tools per swipe page, all ten reachable, native-scroll indicators, arrows/dots/keyboard, tool routing, recent projects, safe text and fullscreen toggle/fallback.');
})().catch(error=>{console.error(error);process.exit(1);});

require('./check_photo_retry.cjs');
