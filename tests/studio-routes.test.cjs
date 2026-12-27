const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),{JSDOM}=require('jsdom');
function setup(){const w=new JSDOM('<div id="screen"></div>',{runScripts:'outside-only',url:'https://app.test'}).window,calls=[];w.setNav=()=>{};w.toast=message=>{throw Error(message)};w.renderCreateHub=()=>calls.push('back');w.neneOpenVideoEditor=options=>calls.push(options);w.neneOpenVideoStudio=type=>calls.push(type);const source=fs.readFileSync('index.html','utf8');w.eval('const screen=document.getElementById("screen");'+source.slice(source.indexOf('function openFeature(type){'),source.indexOf('function chips(arr)')));return {w,calls};}
test('Music, Captions and Formats shortcuts open actual editor tools',async()=>{const t=setup();for(const [key,tool] of [['audio','Audio'],['captions','Captions'],['formats','Format']]){await t.w.openFeature(key);assert.equal(t.calls.at(-1).tool,tool);}t.w.close();});
test('unconnected Studio capabilities provide truthful status and working alternatives, with no fake save or queued actions',async()=>{const t=setup();for(const key of ['models','images','enhance','translate']){await t.w.openFeature(key);const d=t.w.document;assert.match(d.body.textContent,/not (available|connected)/);assert.doesNotMatch(d.body.textContent,/Build in prototype|queued|workflow saved/);const button=d.querySelector('.gold');await button.onclick();assert.ok(t.calls.length);await t.w.openFeature(key);await d.querySelector('.back').onclick();assert.equal(t.calls.at(-1),'back');}t.w.close();});

test('My Creations AI Voice opens a library, not the generation form',()=>{
 const {w}=setup(),d=w.document;
 let nav,library,creator=false;w.setNav=key=>{nav=key;};w.openFeature=()=>{creator=true;};
 w.neneLoadSavedVoiceTracks=root=>{library=root;};
 const source=fs.readFileSync('index.html','utf8');
 w.eval('const screen=document.getElementById("screen");'+source.slice(source.indexOf('function renderCreations(category){'),source.indexOf('// The dedicated Profile module')));
 w.renderCreations('voice');
 assert.equal(nav,'creations');assert.equal(d.querySelector('h1').textContent,'AI Voice');
 assert.equal(library,d.getElementById('neneCreationCategory'));assert.equal(creator,false);
 w.renderCreations();assert.ok([...d.querySelectorAll('button.card b')].some(b=>b.textContent==='AI Voice'));w.close();
});

test('Story creator’s on-screen arrow points to Create, not Home',()=>{
 const html=fs.readFileSync('index.html','utf8');
 const storyTool=html.slice(html.indexOf('function openTool(type){'),html.indexOf('const genBtn=document.getElementById(\'neneGenerateBtn\');'));
 assert.match(storyTool,/aria-label="Back to Create" onclick="renderCreateHub\(\)"/);
 assert.doesNotMatch(storyTool,/Back to Home/);
});

test('Studio Edit and Picture Editor arrows return directly to Create',async()=>{
 const {w}=setup();let destination;
 w.renderCreateHub=()=>{destination='create';};w.neneOpenStudio=()=>{destination='other studio';};
 w.neneAuthGetUserId=async()=>null;
 w.eval(fs.readFileSync('photo-design.js','utf8'));
 w.neneOpenMediaEditing();
 w.document.querySelector('.toolhead .back').click();assert.equal(destination,'create');
 destination=null;await w.neneOpenPhotoDesign();w.document.querySelector('.toolhead .back').click();
 assert.equal(destination,'create');w.close();
});
