/* Local Nene Prompt Helper. No model call, generation request or wallet changes. */
(() => {
 'use strict';
 let history=new WeakMap(),epoch=0,active=null;
 const mounted=new WeakSet(),fields=[['Visual style','neneStyle'],['Shot','neneShot'],['Camera','neneCamera'],['Lighting','neneLighting'],['Motion','neneMotion']];
 const visualOptions=[
  ['Visual style','style',['Cinematic','Photorealistic','Animated','3D','Documentary','Minimalist']],
  ['Camera','camera',['Static locked camera','Slow dolly-in','Gentle tracking shot','Slow orbit','Smooth cinematic camera']],
  ['Lighting','lighting',['Natural cinematic lighting','Golden-hour lighting','Soft diffused lighting','Dramatic high-contrast lighting']],
 ];
 const palettes=['Warm gold and amber','Cool blue and silver','Natural earthy tones','Pastel colours','Rich jewel tones','Monochrome'];
 const node=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;};
 const notice=t=>window.toast?.(t),nativeSnapshot=specs=>JSON.stringify(specs.filter(s=>s.native).map(s=>[s.id,s.native.value]));
 const allowed=s=>[...s.native.options].filter(o=>!o.disabled).map(o=>({value:o.value,label:o.textContent||o.value}));
 const nativeSpec=(label,id)=>{const native=document.getElementById(id);return native?.tagName==='SELECT'&&native.options.length?{label,id,native}:null;};
 function specsFor(ctx){
  if(ctx.kind==='video'||ctx.kind==='image'){
   const list=ctx.kind==='image'?fields.filter(([label])=>['Camera','Motion'].includes(label)):fields;
   return [...list.map(([label,id])=>nativeSpec(label,id)).filter(Boolean),...(ctx.kind==='video'?[{label:'Colour palette',id:'palette',options:palettes}]:[]),nativeSpec('Output format','neneAspectRatio')].filter(Boolean);
  }
  const list=ctx.kind==='edit'?[['Lighting','lighting',visualOptions[2][2]]]:visualOptions;
  const specs=list.map(([label,id,options])=>id==='style'&&ctx.styleId&&nativeSpec(label,ctx.styleId)||{label,id,options});
  specs.push({label:'Colour palette',id:'palette',options:palettes});
  if(ctx.ratioId)specs.push(nativeSpec('Output format',ctx.ratioId));
  return specs.filter(Boolean);
 }
 function compose(idea,ctx,specs,draft){
  const prefs=specs.filter(s=>s.label!=='Output format'&&draft[s.id]).map(s=>s.label+': '+draft[s.id]);
  const story=ctx.kind==='story'?'Introduce the setting and main characters, show a clear goal or conflict, build tension through meaningful choices, and finish with a memorable resolution. Include visual actions, locations and emotional changes that can be filmed as short scenes.':'Keep the main action readable and visual details consistent across frames; avoid unintended flicker or distortion.';
  const preserve=ctx.kind==='image'?'Preserve the supplied image, subject, photographic appearance, lighting and background; animate only the requested motion.':ctx.kind==='edit'?'Apply only the requested changes; preserve everything else in the supplied media.':'Preserve the subjects, setting, actions, mood and artistic style in the scene brief.';
  return 'Scene brief:\n'+idea+'\n\nProduction guidance:\n'+preserve+' Explicit instructions in the brief take priority over the preferences below. '+story+'\n\nProduction preferences (only where compatible with the scene brief):\n'+(prefs.length?prefs.join('\n'):'Use the visual direction already described in the brief.');
 }
 function originals(specs){return Object.fromEntries(specs.filter(s=>s.native).map(s=>[s.id,s.native.value]));}
 function setNative(specs,values){
  if(specs.some(s=>s.native&&Object.hasOwn(values,s.id)&&(s.native.disabled||!allowed(s).some(o=>o.value===values[s.id]))))return false;
  for(const s of specs)if(s.native&&Object.hasOwn(values,s.id)&&s.native.value!==values[s.id]){
   s.native.value=values[s.id];s.native.dispatchEvent(new Event('change',{bubbles:true}));s.native.dispatchEvent(new Event('input',{bubbles:true}));
  }
  return true;
 }
 function undoButton(field){
  let button=document.getElementById('neneUndoPrompt');
  if(!button){button=node('button','Undo last enhancement','btn');button.id='neneUndoPrompt';button.type='button';button.classList.add('nene-prompt-undo');const wrapper=field.closest('label');if(wrapper)wrapper.after(button);else field.parentNode.append(button);}
  button.onclick=()=>{
   const saved=history.get(field);if(!saved)return;
   const specs=specsFor(saved.ctx);
   if(field.disabled||field.readOnly||saved.autoSynced||field.value!==saved.enhanced||nativeSnapshot(specs)!==saved.preferences){notice('Your prompt or setup has changed. Undo will not overwrite your edits.');return;}
   if(!setNative(specs,saved.beforeNative)){notice('A previous setting is no longer supported. Your edits have been kept.');return;}
   field.value=saved.before;history.delete(field);button.remove();field.dispatchEvent(new Event('input',{bubbles:true}));notice('Original prompt restored.');
  };
 }
 function open(field,ctx={kind:'video'}){
  if(!field?.isConnected)return;
  if(field.disabled||field.readOnly||ctx.canEdit?.()===false){notice('Finish the current request before editing your prompt.');return;}
  if(!field.value.trim()){notice('Describe your idea first, then preview the enhancement.');field.focus();return;}
  const saved=history.get(field),before=field.value,specs=specsFor(ctx),openedEpoch=epoch,initialNative=nativeSnapshot(specs),beforeNative=originals(specs);
  const alreadyStructured=saved&&before.includes('\n\nProduction guidance:\n')&&before.includes('\n\nProduction preferences (only where compatible with the scene brief):\n');
  let manual=alreadyStructured&&(saved.manual||before!==saved.enhanced);
  const idea=saved&&(before===saved.enhanced||alreadyStructured)?saved.idea:before.trim();
  const limit=Math.min(field.maxLength>0?field.maxLength:10000,ctx.maxLength||10000);
  if(idea.length>Math.min(6000,limit)){notice('Shorten your idea before using Nene Prompt Helper.');return;}
  const draft=Object.fromEntries(specs.map(s=>[s.id,s.native?s.native.value:(saved?.local?.[s.id]||'')]));
  let suggested=manual?before:compose(idea,ctx,specs,draft);
  const root=node('div',undefined,'nene-prompt-helper'),head=node('div',undefined,'nene-prompt-head'),text=node('div');
  if(window.neneAssistantPortrait){
   const portrait=window.neneAssistantPortrait('Nene, your AI assistant','nene-prompt-avatar');head.append(portrait);
  }
  text.append(node('span','NENE ASSISTANT','eyebrow'),node('h2','Prompt Helper'));
  head.append(text);root.append(head,node('p',ctx.kind==='image'?'Choose camera movement and motion without restyling the source image.':'Choose an optional look and direction. Your original idea always takes priority.','subtitle'));
  const grid=node('div',undefined,'nene-prompt-options');
  const editor=node('textarea');editor.id='nenePromptSuggestion';editor.value=suggested;editor.rows=8;editor.maxLength=limit;
  const status=node('p','','nene-prompt-status');status.setAttribute('role','status');status.setAttribute('aria-live','polite');
  const count=node('small','','nene-prompt-count');
  function syncCount(){count.textContent=editor.value.length.toLocaleString()+' / '+limit.toLocaleString()+' characters';}
  function refreshSuggestion(){
   const following=editor.value===suggested&&!manual;
   const next=compose(idea,ctx,specs,draft);
   if(following){editor.value=next;status.textContent='';}
   else status.textContent='Your edited draft was kept. Use Rebuild draft only if you want to replace those edits.';
   suggested=next;syncCount();
  }
  for(const s of specs){
   const choice=node('label',undefined,'nene-prompt-option'),name=node('span',s.label,'label'),select=node('select');
   select.dataset.nenePromptChoice=s.id;select.setAttribute('aria-label',s.label);
   const values=s.native?allowed(s):[{value:'',label:'No preference'},...s.options.map(value=>({value,label:value}))];
   if(s.native&&!values.some(o=>o.value===draft[s.id]))continue;
   for(const option of values){const o=node('option',option.label);o.value=option.value;select.append(o);}
   select.value=draft[s.id];select.disabled=!!s.native&&(s.native.disabled||values.length===1);
   select.addEventListener('change',()=>{draft[s.id]=select.value;refreshSuggestion();});
   choice.append(name,select);grid.append(choice);
  }
  root.append(grid);
  const original=node('details'),summary=node('summary','Your current prompt'),copy=node('p',before,'subtitle');
  copy.style.whiteSpace='pre-wrap';original.append(summary,copy);root.append(original);
  const label=node('label','Preview and edit','label');label.htmlFor=editor.id;
  root.append(label,editor,count,status);
  editor.addEventListener('input',syncCount);syncCount();
  const rebuild=node('button','Rebuild draft','nene-prompt-rebuild');rebuild.type='button';
  rebuild.onclick=()=>{
   if(editor.value!==suggested&&!window.confirm('Replace your preview edits with a rebuilt draft? Your original prompt will stay unchanged.'))return;
   editor.value=compose(idea,ctx,specs,draft);suggested=editor.value;manual=false;status.textContent='Draft rebuilt for review.';syncCount();
  };root.append(rebuild,node('p','This helper runs on your device. Applying a prompt does not generate media or use credits. Output quality can vary.','nene-prompt-note'));
  const row=node('div',undefined,'row'),cancel=node('button','Keep original','btn'),apply=node('button','Use this prompt','btn gold');cancel.type=apply.type='button';row.append(cancel,apply);root.append(row);
  window.showModal('');document.getElementById('modalbox').replaceChildren(root);active=root;
  cancel.onclick=()=>{if(active===root)active=null;window.closeModal();};
  apply.onclick=()=>{
   if(!field.isConnected||field.disabled||field.readOnly||openedEpoch!==epoch||ctx.canEdit?.()===false){if(active===root)active=null;window.closeModal();return;}
   if(field.value!==before||nativeSnapshot(specs)!==initialNative||specs.some(s=>s.native&&document.getElementById(s.id)!==s.native)){status.textContent='Your original prompt or controls changed while the preview was open. Close and preview again to preserve those edits.';return;}
   const value=editor.value.trim();if(!value||value.length>limit){status.textContent='Use a prompt between 1 and '+limit.toLocaleString()+' characters.';return;}
   const selectedNative=Object.fromEntries(specs.filter(s=>s.native).map(s=>[s.id,draft[s.id]]));
   if(!setNative(specs,selectedNative)){status.textContent='A selected setting is no longer supported. Close and preview again.';return;}
   history.set(field,{ctx,idea,before:saved&&!saved.autoSynced&&before===saved.enhanced?saved.before:before,beforeNative:saved&&!saved.autoSynced&&before===saved.enhanced?saved.beforeNative:beforeNative,enhanced:value,manual:manual||value!==suggested,preferences:nativeSnapshot(specs),local:Object.fromEntries(specs.filter(s=>!s.native).map(s=>[s.id,draft[s.id]]))});
   field.value=value;undoButton(field);field.dispatchEvent(new Event('input',{bubbles:true}));if(active===root)active=null;window.closeModal();notice('Prompt updated. Undo is available.');
  };
 }
 window.enhanceNenePrompt=function(kind='video'){open(document.getElementById('prompt'),{kind:typeof kind==='string'?kind:'video',maxLength:5000});};
 window.NENEPromptAssist={
  open,
  mount(field,ctx={}){
   if(!field||mounted.has(field))return;
   mounted.add(field);
   const button=node('button','✦ Nene Prompt Helper','btn nene-prompt-launch');button.type='button';
   button.onclick=()=>open(field,ctx);(field.closest('label')||field).after(button);
  },
  // The text-to-video credit review is itself the explicit review step.
  // Sync only helper-generated preference lines; never overwrite the user's brief.
  syncVideoControls(field){
   const state=history.get(field);
   if(!state||state.ctx.kind!=='video'||!field.isConnected||field.disabled||field.readOnly)return;
   const specs=specsFor(state.ctx),snapshot=nativeSnapshot(specs);
   if(state.preferences===snapshot)return;
   const previous=Object.fromEntries(JSON.parse(state.preferences));
   const separator='\n\nProduction preferences (only where compatible with the scene brief):\n';
   const value=field.value,at=value.indexOf(separator);
   if(at<0||at!==value.lastIndexOf(separator)){
    // A replacement/unstructured prompt is now the user's own text.
    // The normal video payload adds the current production settings.
    history.delete(field);document.getElementById('neneUndoPrompt')?.remove();return;
   }
   let synced=value;
   if(value===state.enhanced&&!state.manual){
    const prefs=Object.fromEntries(specs.map(s=>[s.id,s.native?s.native.value:(state.local?.[s.id]||'')]));
    synced=compose(state.idea,state.ctx,specs,prefs);
   }else{
    const start=at+separator.length,body=value.slice(start);
    const lines=body.split('\n');
    for(const spec of specs){
     if(!spec.native||spec.label==='Output format'||!previous[spec.id]||previous[spec.id]===spec.native.value)continue;
     const oldLine=spec.label+': '+previous[spec.id];
     // A changed/deleted line is a manual preference, not ours to overwrite.
     if(lines.filter(line=>line===oldLine).length===1)lines[lines.indexOf(oldLine)]=spec.label+': '+spec.native.value;
    }
    synced=value.slice(0,start)+lines.join('\n');
    state.manual=true;
   }
   // No network request or generation here. Keep undo from reverting
   // independently selected controls after automatic synchronization.
   state.preferences=snapshot;state.enhanced=synced;state.autoSynced=true;
   if(synced!==value){field.value=synced;field.dispatchEvent(new Event('input',{bubbles:true}));}
  },
  forGeneration(field,originalFallback){
   const state=history.get(field);
   if(state){
    if(state.preferences!==nativeSnapshot(specsFor(state.ctx))){notice('Production controls changed. Preview and apply your prompt again before generating.');return null;}
    return field.value.trim();
   }
   return originalFallback;
  }
 };
 window.addEventListener('nene-auth-changed',()=>{
  epoch++;history=new WeakMap();
  if(active&&document.getElementById('modalbox')?.contains(active)){active.remove();window.closeModal();}
  active=null;document.querySelectorAll('#neneUndoPrompt').forEach(b=>b.remove());
 });
})();
