const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{JSDOM}=require('jsdom');
const html=fs.readFileSync('index.html','utf8');
test('premium nav preserves labels and routes and marks one current page',()=>{
 const markup=html.match(/<div class="bottom"[^>]*>[\s\S]*?<\/div>/)[0];
 const dom=new JSDOM(markup,{runScripts:'outside-only'}),w=dom.window,d=w.document;
 w.eval(html.slice(html.indexOf('function setNav(key){'),html.indexOf('function renderHome(){')));
 const calls=[];for(const [fn,key] of [['renderHome','home'],['renderCreations','creations'],['renderCreateHub','create'],['renderProfile','profile']])w[fn]=()=>{calls.push(key);w.setNav(key)};
 w.recoverPendingJob=()=>{};
 const begin=html.indexOf("document.querySelectorAll('.nav').forEach(button=>button.addEventListener('click',");
 w.eval(html.slice(begin,html.indexOf('\nrenderHome();',begin)));
 const buttons=[...d.querySelectorAll('.nav')];assert.deepEqual(buttons.map(x=>x.dataset.nav),['home','creations','create','profile']);
 for(const button of buttons){button.click();assert.equal(d.querySelectorAll('.nav.active').length,1);assert.equal(d.querySelectorAll('.nav[aria-current=page]').length,1);assert.equal(d.querySelector('.nav[aria-current=page]').dataset.nav,button.dataset.nav)}
 assert.deepEqual(calls,['home','creations','create','profile']);dom.window.close();
});
test('all ten uploads are click-only, with three first-load posters, modal cleanup and original cards preserved',async()=>{
 const dom=new JSDOM('<div id="screen"><main><section class="premiere"><div class="film"></div><h1></h1><button class="try-style"></button><button class="film-play"></button><progress></progress></section><div class="explore-title"><button aria-expanded="false">See all</button></div><div id="examples"></div><div class="comparison"><input></div></main></div>',{runScripts:'outside-only',url:'https://app.test/'});
 const w=dom.window,d=w.document;let play=0,pause=0,load=0;
 w.IntersectionObserver=class{observe(){}disconnect(){}};
 w.matchMedia=()=>({matches:true});w.cancelAnimationFrame=()=>{};w.requestAnimationFrame=()=>1;
 w.HTMLMediaElement.prototype.play=function(){play++;return Promise.resolve()};
 w.HTMLMediaElement.prototype.pause=function(){pause++};
 w.HTMLMediaElement.prototype.load=function(){load++};
 w.HTMLElement.prototype.scrollIntoView=function(){};
 w.eval(fs.readFileSync('premiere.js','utf8'));
 const cards=[...d.querySelectorAll('#examples .showcase-card')];assert.equal(cards.length,14);
 assert.deepEqual(cards.filter(x=>!x.hidden).map(x=>x.querySelector('img').getAttribute('src')),['./showcase-media/creation-08.webp','./showcase-media/creation-06.webp','./showcase-media/creation-04.webp']);
 assert.equal(d.querySelectorAll('video').length,0);assert.equal(play,0);assert.equal(cards.filter(x=>x.querySelector('img').hasAttribute('src')).length,3);
 d.querySelector('.explore-title button').click();assert.equal(cards.filter(x=>!x.hidden).length,14);
 for(const c of cards.slice(0,10)){
  c.click();const dialog=d.querySelector('dialog');const v=dialog.querySelector('video');assert.ok(v.controls);assert.equal(v.preload,'none');assert.ok(/showcase-media\/creation-\d\d\.mp4$/.test(v.getAttribute('src')));assert.ok(fs.existsSync(v.getAttribute('src')));assert.equal(d.querySelectorAll('dialog').length,1);
  dialog.querySelector('button').click();assert.equal(d.querySelectorAll('dialog').length,0);assert.equal(v.hasAttribute('src'),false)
 }
 assert.equal(play,10);assert.ok(pause>=10);assert.ok(load>=10);
 cards[0].click();const vp=d.querySelector('dialog video');d.getElementById('screen').replaceChildren();await new Promise(r=>w.setTimeout(r,10));assert.equal(vp.hasAttribute('src'),false);
 dom.window.close();
});
test('new video resources bypass the service worker and never join the shell',()=>{
 const source=fs.readFileSync('sw.js','utf8'),handlers={};vm.runInNewContext(source,{self:{location:{origin:'https://app.test'},registration:{scope:'https://app.test/'},addEventListener:(n,f)=>handlers[n]=f},URL});
 for(const n of ['01','10']){let responded=false;handlers.fetch({request:{method:'GET',url:'https://app.test/showcase-media/creation-'+n+'.mp4?v=1'},respondWith:()=>responded=true});assert.equal(responded,false)}
 assert.doesNotMatch(source.split('self.addEventListener')[0],/showcase-media\//);
});

test('gold headings are scoped to NENE AI branding and Home main titles',()=>{
 const css=fs.readFileSync('creative.css','utf8');
 const rules=css.split('/* Gold brand and main Home headings only;')[1];
 assert.ok(rules);
 const declaration=rules.match(/([^{}]+)\{\s*color:var\(--accent,#ffca65\);\s*\}/);
 assert.ok(declaration);
 const selectors=declaration[1].split('*/')[1].trim().split(',').map(t=>t.trim());
 assert.deepEqual(selectors,['.app > header .logo','#screen .creative-home .premiere h1','#screen .creative-home > h2','#screen .creative-home > .explore-title h2']);
 assert.match(html,/Quick Create/);assert.match(html,/Explore Creations/);assert.match(html,/Before &amp; After/);
 assert.match(css,/\.shortcuts button\{[^}]*color:white/);
});
