const {test}=require('node:test'),assert=require('node:assert/strict');
const {JSDOM}=require('jsdom');const fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../prompt-assist.js'),'utf8');
function setup(){
 const dom=new JSDOM('<div id="screen"><div><textarea id="prompt"></textarea></div><select id="neneStyle"><option>3D</option><option>Cinematic</option></select><select id="neneShot"><option>Wide shot</option></select><select id="neneCamera"><option>Static locked camera</option></select><select id="neneLighting"><option>Soft studio light</option></select><select id="neneMotion"><option>Gentle movement</option></select></div><div id="modalbox"></div>',{url:'https://nene.test',runScripts:'outside-only'});
 const w=dom.window;let requests=0,notice='';w.fetch=()=>{requests++;throw Error('No remote requests allowed');};w.credits=123;w.toast=text=>notice=text;w.showModal=()=>{};w.closeModal=()=>w.document.getElementById('modalbox').replaceChildren();w.eval(source);
 const field=w.document.getElementById('prompt');const button=text=>[...w.document.querySelectorAll('button')].find(b=>b.textContent===text);
 return {dom,w,field,button,get requests(){return requests;},get notice(){return notice;}};
}
test('preview preserves the idea and selected style without submitting or charging',()=>{
 const s=setup();s.field.value='An animated blue bird lands on a branch. Keep the camera still.';s.w.enhanceNenePrompt();
 const draft=s.w.document.getElementById('nenePromptSuggestion').value;assert.ok(draft.includes(s.field.value));assert.match(draft,/Visual style: 3D/);assert.match(draft,/Camera: Static locked camera/);assert.doesNotMatch(draft,/photorealistic|natural human motion/);assert.equal(s.requests,0);assert.equal(s.w.credits,123);
 s.button('Keep original').click();assert.equal(s.field.value,'An animated blue bird lands on a branch. Keep the camera still.');s.dom.window.close();
});
test('apply is explicit and undo restores the exact original text',()=>{
 const s=setup(),original='  A blue bird in a painted world.  ';s.field.value=original;s.w.enhanceNenePrompt();assert.equal(s.field.value,original);s.button('Use this prompt').click();assert.match(s.field.value,/Production guidance/);s.w.document.getElementById('neneUndoPrompt').click();assert.equal(s.field.value,original);s.dom.window.close();
});
test('repeated enhancement never stacks guidance or changes the original undo target',()=>{
 const s=setup();s.field.value='A paper boat floats downstream.';for(let i=0;i<3;i++){s.w.enhanceNenePrompt();s.button('Use this prompt').click();}
 assert.equal(s.field.value.split('Production guidance:').length-1,1);assert.equal(s.w.document.querySelectorAll('#neneUndoPrompt').length,1);s.w.document.getElementById('neneUndoPrompt').click();assert.equal(s.field.value,'A paper boat floats downstream.');s.dom.window.close();
});
test('manual edits survive repeated previews and undo does not overwrite later edits',()=>{
 const s=setup();s.field.value='A bird on a branch.';s.w.enhanceNenePrompt();s.button('Use this prompt').click();s.field.value+='\nUse a hand-painted texture.';const manual=s.field.value;
 s.w.enhanceNenePrompt();assert.equal(s.w.document.getElementById('nenePromptSuggestion').value,manual);s.button('Use this prompt').click();s.w.enhanceNenePrompt();assert.equal(s.w.document.getElementById('nenePromptSuggestion').value,manual);s.button('Keep original').click();s.field.value+=' More leaves.';s.w.document.getElementById('neneUndoPrompt').click();assert.ok(s.field.value.endsWith('More leaves.'));assert.match(s.notice,/not overwrite/);s.dom.window.close();
});
test('stale previews cannot overwrite edits or a different screen',()=>{
 const s=setup();s.field.value='Original idea';s.w.enhanceNenePrompt();s.field.value='New idea';s.button('Use this prompt').click();assert.equal(s.field.value,'New idea');assert.match(s.w.document.querySelector('[role=status]').textContent,/changed/);s.dom.window.close();
});
test('generation uses the reviewed prompt once and requires review after control changes',()=>{
 const s=setup();s.field.value='An animated bird';s.w.enhanceNenePrompt();s.button('Use this prompt').click();assert.equal(s.w.NENEPromptAssist.forGeneration(s.field,'duplicated fallback'),s.field.value);s.w.document.getElementById('neneStyle').value='Cinematic';assert.equal(s.w.NENEPromptAssist.forGeneration(s.field,'fallback'),null);s.w.enhanceNenePrompt();s.button('Use this prompt').click();assert.match(s.field.value,/Visual style: Cinematic/);assert.equal(s.w.NENEPromptAssist.forGeneration(s.field,'fallback'),s.field.value);s.dom.window.close();
});
test('empty input and HTML-like ideas are handled safely',()=>{
 const s=setup();s.w.enhanceNenePrompt();assert.equal(s.w.document.getElementById('nenePromptSuggestion'),null);assert.match(s.notice,/Describe your idea/);s.field.value='<img src=x onerror=alert(1)> balloon';s.w.enhanceNenePrompt();assert.equal(s.w.document.querySelector('#modalbox img'),null);assert.match(s.w.document.getElementById('nenePromptSuggestion').value,/<img/);s.dom.window.close();
});

const choice=(s,id)=>s.w.document.querySelector('[data-nene-prompt-choice="'+id+'"]');
const select=(s,id,value)=>{const e=choice(s,id);e.value=value;e.dispatchEvent(new s.w.Event('change',{bubbles:true}));};
test('helper chooses supported native controls only on explicit apply; colour appears in preview and undo restores controls',()=>{
 const s=setup(),style=s.w.document.getElementById('neneStyle');
 const ratio=s.w.document.createElement('select');ratio.id='neneAspectRatio';ratio.innerHTML='<option>16:9</option><option>9:16</option>';s.w.document.getElementById('screen').append(ratio);
 s.field.value='A sunset at the beach.';
 s.w.enhanceNenePrompt();select(s,'neneStyle','Cinematic');select(s,'neneAspectRatio','9:16');select(s,'palette','Warm gold and amber');
 const draft=s.w.document.getElementById('nenePromptSuggestion').value;assert.match(draft,/Colour palette: Warm gold and amber/);
 assert.match(draft,/Visual style: Cinematic/);assert.equal(style.value,'3D');assert.equal(ratio.value,'16:9');assert.equal(s.field.value,'A sunset at the beach.');
 s.button('Use this prompt').click();assert.equal(style.value,'Cinematic');assert.equal(ratio.value,'9:16');assert.equal(s.field.value,draft);assert.equal(s.requests,0);
 s.w.document.getElementById('neneUndoPrompt').click();assert.equal(style.value,'3D');assert.equal(ratio.value,'16:9');assert.equal(s.field.value,'A sunset at the beach.');s.dom.window.close();
});
test('image-to-video protects source and does not allow unsupported crop or restyle preferences',()=>{
 const s=setup();const ratio=s.w.document.createElement('select');ratio.id='neneAspectRatio';ratio.innerHTML='<option value="source">Match original image</option>';s.w.document.getElementById('screen').append(ratio);
 s.field.value='Move the wind through the hair.';s.w.enhanceNenePrompt('image');
 assert.equal(choice(s,'neneStyle'),null);assert.equal(choice(s,'neneLighting'),null);assert.equal(choice(s,'palette'),null);assert.equal(choice(s,'neneAspectRatio').disabled,true);
 const draft=s.w.document.getElementById('nenePromptSuggestion').value;
 assert.match(draft,/Preserve the supplied image/);assert.match(draft,/Camera: Static locked camera/);assert.doesNotMatch(draft,/Visual style:/);assert.equal(s.requests,0);s.dom.window.close();
});
test('cancelling after changing helper options does not mutate underlying form or prompt',()=>{
 const s=setup();s.field.value='Flying paper kite';s.w.enhanceNenePrompt();select(s,'neneStyle','Cinematic');s.button('Keep original').click();
 assert.equal(s.w.document.getElementById('neneStyle').value,'3D');assert.equal(s.field.value,'Flying paper kite');assert.equal(s.requests,0);s.dom.window.close();
});
test('owner switch and disabled field block stale helper apply',()=>{
 const s=setup();s.field.value='A bird';s.w.enhanceNenePrompt();const apply=s.button('Use this prompt');s.w.dispatchEvent(new s.w.Event('nene-auth-changed'));s.field.value='New owner idea';apply.click();assert.equal(s.field.value,'New owner idea');
 s.field.disabled=true;s.w.enhanceNenePrompt();assert.equal(s.w.document.getElementById('nenePromptSuggestion'),null);assert.equal(s.requests,0);s.dom.window.close();
});
test('story uses optional visual direction and actual native story format; mounting never duplicates',()=>{
 const s=setup();const ratio=s.w.document.createElement('select');ratio.id='storyFormat';ratio.innerHTML='<option>16:9</option><option>9:16</option>';s.w.document.getElementById('screen').append(ratio);
 s.field.value='A young inventor discovers a lost city';const ctx={kind:'story',ratioId:'storyFormat',maxLength:6000};
 s.w.NENEPromptAssist.mount(s.field,ctx);s.w.NENEPromptAssist.mount(s.field,ctx);
 assert.equal(s.w.document.querySelectorAll('.nene-prompt-launch').length,1);
 s.button('✦ Nene Prompt Helper').click();assert.equal(choice(s,'storyFormat').options.length,2);select(s,'storyFormat','9:16');select(s,'style','Animated');
 s.button('Use this prompt').click();assert.match(s.field.value,/build tension/);assert.match(s.field.value,/Visual style: Animated/);assert.equal(ratio.value,'9:16');assert.equal(s.requests,0);s.dom.window.close();
});
test('picture/video edit helper omits camera and ratio settings, enforces the actual field length',()=>{
 const s=setup();s.field.value='Change the flower to a rose';s.field.maxLength=2000;s.w.NENEPromptAssist.open(s.field,{kind:'edit'});
 assert.equal(choice(s,'camera'),null);assert.equal(choice(s,'storyFormat'),null);
 const editor=s.w.document.getElementById('nenePromptSuggestion');assert.match(editor.value,/Apply only the requested changes/);assert.equal(editor.maxLength,2000);
 editor.value='a'.repeat(2001);s.button('Use this prompt').click();assert.equal(s.field.value,'Change the flower to a rose');assert.match(s.w.document.querySelector('[role=status]').textContent,/2,000/);s.dom.window.close();
});

test('Text to Video credit review syncs changed controls without another helper preview',()=>{
 const s=setup(),style=s.w.document.getElementById('neneStyle');s.field.value='A bird perches on a branch.';
 s.w.enhanceNenePrompt();select(s,'palette','Warm gold and amber');s.button('Use this prompt').click();
 style.value='Cinematic';s.w.NENEPromptAssist.syncVideoControls(s.field);
 assert.match(s.field.value,/A bird perches on a branch/);assert.match(s.field.value,/Visual style: Cinematic/);
 assert.match(s.field.value,/Colour palette: Warm gold and amber/);assert.doesNotMatch(s.field.value,/Visual style: 3D/);
 assert.equal(s.w.NENEPromptAssist.forGeneration(s.field,'fallback'),s.field.value);
 const synced=s.field.value;s.w.NENEPromptAssist.syncVideoControls(s.field);assert.equal(s.field.value,synced);
 s.w.document.getElementById('neneUndoPrompt').click();assert.equal(style.value,'Cinematic');assert.equal(s.field.value,synced);
 assert.equal(s.requests,0);assert.equal(s.w.credits,123);s.dom.window.close();
});
test('automatic review sync preserves user-edited brief and custom preferences',()=>{
 const s=setup(),style=s.w.document.getElementById('neneStyle');
 s.field.value='A bird';s.w.enhanceNenePrompt();s.button('Use this prompt').click();
 s.field.value=s.field.value.replace('A bird','Two birds').replace('Camera: Static locked camera','Camera: my own camera direction')+'\nKeep yellow feathers.';
 style.value='Cinematic';s.w.NENEPromptAssist.syncVideoControls(s.field);
 assert.match(s.field.value,/Two birds/);assert.match(s.field.value,/Camera: my own camera direction/);assert.match(s.field.value,/Keep yellow feathers/);
 assert.match(s.field.value,/Visual style: Cinematic/);assert.equal(s.w.NENEPromptAssist.forGeneration(s.field,'fallback'),s.field.value);
 assert.equal(s.requests,0);s.dom.window.close();
});
test('replacing the helper prompt preserves the new text and returns to normal review',()=>{
 const s=setup();s.field.value='Old idea';s.w.enhanceNenePrompt();s.button('Use this prompt').click();
 s.field.value='New original idea';s.w.document.getElementById('neneStyle').value='Cinematic';s.w.NENEPromptAssist.syncVideoControls(s.field);
 assert.equal(s.field.value,'New original idea');assert.equal(s.w.NENEPromptAssist.forGeneration(s.field,'normal current controls'),'normal current controls');
 assert.equal(s.w.document.getElementById('neneUndoPrompt'),null);s.dom.window.close();
});
