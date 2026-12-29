/* Private account profiles and support intake. Only server receipts confirm submission. */
(() => {
 'use strict';
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const button=(label,action)=>`<button type="button" class="btn" data-profile-action="${action}">${label}</button>`;
 let owner=null,epoch=0;
 function key(){if(!owner)throw Error('Sign in first.');return 'nene_profile_v1:'+owner;}
 function read(){try{return JSON.parse(localStorage.getItem(key())||'{}');}catch(_){return {};}}
 function saveLocal(value){try{localStorage.setItem(key(),JSON.stringify(value));return true;}catch(_){toast('Could not save. Browser storage may be full or blocked.');return false;}}
 async function api(path,options={},expectedOwner=owner){
  // Read-only profile access still requires verified account ownership on
  // the backend; do not block it on a separate agreement lookup. Mutations
  // retain the existing agreement-checked token and account guard.
  const readOnly=!options.method||options.method==='GET';
  const token=await (readOnly&&window.neneAuthGetAccountToken?window.neneAuthGetAccountToken():window.neneAuthGetAccessToken?.());
  if(!token||!expectedOwner)throw Error('Sign in again to continue.');
  let subject;try{subject=JSON.parse(atob(token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/'))).sub;}catch(_){}
  if(subject!==expectedOwner)throw Error('Account changed. Open this screen again.');
  const base=window.NENE_DIRECTOR_CONFIG?.backendUrl;if(!base)throw Error('Account service is unavailable.');
  const response=await fetch(base.replace(/\/$/,'')+'/api/account/'+path,{...options,headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},cache:'no-store'});
  let data;try{data=await response.json();}catch(_){throw Error('The server response could not be confirmed.');}
  if(!response.ok)throw Error(typeof data.detail==='string'?data.detail:'The server could not save this request.');
  if(expectedOwner!==await window.neneAuthGetUserId?.())throw Error('Account changed. Reopen this screen to check the result.');
  return data;
 }
 async function save(value,fields){
  const expectedOwner=owner;const patch={};for(const field of fields)if(value[field]!==undefined)patch[field==='displayName'?'display_name':field]=value[field];
  try{await api('profile',{method:'PATCH',body:JSON.stringify(patch)},expectedOwner);if(owner!==expectedOwner)return false;saveLocal(value);return true;}
  catch(error){toast(error.message+' Your changes have not been confirmed.');return false;}
 }
 function fromServer(data,local){return {...local,displayName:data.display_name||'',photo:data.photo||'',brand:data.brand||{}};}
 async function sendReport(report,expectedOwner=owner){
  const payload={request_id:report.request_id,kind:report.kind,message:report.message};if(report.kind==='rating')payload.rating=Number(report.rating);
  const result=await api('reports',{method:'POST',body:JSON.stringify(payload)},expectedOwner);
  if(owner!==expectedOwner)throw Error('Account changed. Reopen Your reports.');
  const state=read();state.reports=(state.reports||[]).map(item=>item.request_id===report.request_id?{...item,status:'received',id:result.report.id}:item);saveLocal(state);return result;
 }
 function download(value,name){const blob=new Blob([JSON.stringify(value,null,2)],{type:'application/json'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
 function modal(title,text,actions=''){showModal(`<h2>${esc(title)}</h2><p class="subtitle">${esc(text)}</p><div class="list">${actions}${button('Close','close')}</div>`);bind(document.getElementById('modal')||document);}
 function bind(root){root.querySelectorAll('[data-profile-action]').forEach(el=>{el.onclick=()=>act(el.dataset.profileAction);});}
 async function prepareProfilePhoto(file) {
  const url = URL.createObjectURL(file);
  try {
   const image = new Image();
   await new Promise((resolve, reject) => {
    image.onload = resolve;
    image.onerror = reject;
    image.src = url;
   });
   let output = file;
   if (file.size > 400 * 1024 || !['image/jpeg','image/png','image/webp'].includes(file.type)) {
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 512 / Math.max(image.naturalWidth, image.naturalHeight));
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    output = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.85));
    if (!output || output.size > 400 * 1024) throw new Error('Conversion failed');
   }
   return await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(output);
   });
  } finally {
   URL.revokeObjectURL(url);
  }
 }
 async function authenticated(){if(!await window.neneRequireAccount?.())return false;owner=await window.neneAuthGetUserId?.();return !!owner;}
 const groups=[
  ['Personal information',[['Edit name & photo','name'],['Languages & localization','languages','English'],['Downloads','export','My Creations'],['Brand Kit','brand'],['Create','create']]],
  ['Account & security',[['Manage account','signin'],['Account recovery','reset'],['Security options','account'],['Privacy Center','privacy'],['Delete account & data','deleteAccount']]],
  ['Notifications',null,'notifications'],
  ['Help & support',[['Send feedback','feedback'],['Your reports','reports'],['Rate NENE AI','rating'],['Report a problem','problem'],['Suggest a feature','suggestion'],['Failed generation & credit recovery','recovery'],['Report a credit issue','feedback-credit'],['Usage & fair use','usage'],['Report abuse','abuse']]],
  ['Privacy policy',null,'policy'],
  ['Terms & conditions',[['Terms of Service','terms'],['Paid credits & refund policy','credits'],['Safety & content controls','safety'],['AI content disclosure','disclosure'],['Rights & commercial use','rights']]]
 ];
 const badge=n=>`<i aria-hidden="true" style="background-position:${n%4*100/3}% ${(1+Math.floor(n/4))*100/3}%"></i>`;
 const settingRow=([label,action,note])=>`<button type="button" class="profile-setting-row" data-profile-action="${action}"><span><span class="profile-row-label">${esc(label)}</span>${note?`<small class="profile-row-note">${esc(note)}</small>`:''}</span><span class="profile-chevron" aria-hidden="true">›</span></button>`;
 function paintPhoto(value){
  const slot=document.getElementById('profilePortrait');if(!slot)return;
  const custom=/^data:image\/(png|jpeg|webp);base64,/.test(value.photo||'');
  const img=document.createElement('img');
  img.src=custom?value.photo:'./lagos.webp';
  img.alt=custom?'Your profile photo':'NENE AI portrait';
  if(!custom)img.className='default-portrait';
  slot.replaceChildren(img);
 }
 async function activity(path,id,signal,session){
  const token=await (session||(window.neneAuthGetAccountToken?window.neneAuthGetAccountToken():window.neneAuthGetAccessToken?.()));
  if(!id||!token||JSON.parse(atob(token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/'))).sub!==id)throw Error();
  const base=window.NENE_DIRECTOR_CONFIG.backendUrl.replace(/\/$/,'');
  const response=await fetch(base+'/api/'+path,{signal,cache:'no-store',headers:{Authorization:'Bearer '+token}});
  if(!response.ok)throw Error();
  const data=await response.json();
  if(owner!==id||await window.neneAuthGetUserId?.()!==id)throw Error();
  return data;
 }
 function counts(page,id,current,signal){
  const session=window.neneAuthGetAccountToken?window.neneAuthGetAccountToken():window.neneAuthGetAccessToken?.();
  const requests=[];
  for(const [key,path,field,limit] of [
   ['videos','generations','videos',50],
   ['photos','photo-design/edits','edits',50],
   ['characters','characters?limit=100','items',100]
  ]){
   if(key==='photos'&&window.NENE_PHOTO_DESIGN_PREVIEW!==true)continue;
   requests.push(activity(path,id,signal,session).then(data=>{
    if(!current()||!Array.isArray(data?.[field]))return;
    const count=data[field].length;
    const limited=key==='photos'?data.next_offset>0:count>=limit;
    page.querySelector('[data-count='+key+']').textContent=count+(limited?'+':'');
   }).catch(()=>{})); // Keep unknown totals distinct from an empty library.
  }
  return Promise.all(requests);
 }
 async function historyView(notifications=false){
  if(!await authenticated())return;
  const id=owner;
  const title=notifications?'Notifications':'Transaction history';
  const intro=notifications?'Recent credit updates in this app':'Latest 50 credit entries';
  const links=notifications?button('Generation updates','jobs')+button('Credit history','history')+button('Your reports','reports'):'';
  showModal('<h2>'+title+'</h2><p class="subtitle">'+intro+'</p><div id="profileLedger" aria-live="polite">Loading…</div>'+links+button('Close','close'));
  const box=document.getElementById('profileLedger');bind(box.parentElement);
  const controller=new AbortController(),deadline=setTimeout(()=>controller.abort(),18000);
  try{
   const data=await activity('wallet/ledger?limit='+(notifications?3:50),id,controller.signal);
   if(!box.isConnected||id!==owner)return;
   if(!Array.isArray(data.items))throw Error();
   box.replaceChildren();
   if(!data.items.length)box.textContent='No credit transactions yet.';
   for(const item of data.items){
    const row=document.createElement('div'),date=new Date(item.created_at),amount=Number(item.amount);
    const settled=item.entry_type==='generation_charge'&&amount===0;
    const label=settled?'Reserved credits used':item.entry_type==='reserve'?'Credits reserved':item.entry_type==='release'?'Credits returned':null;
    const type=label||String(item.entry_type||'Credit activity').replace(/_/g,' ').toLowerCase();
    row.innerHTML='<span>'+esc(type.charAt(0).toUpperCase()+type.slice(1))+'<small>'+esc(isNaN(date)?'':date.toLocaleString())+'</small></span><b>'+esc(settled?'Settled':Number.isFinite(amount)?amount.toLocaleString(undefined,{signDisplay:'exceptZero'}):'—')+'</b>';
    box.append(row);
   }
  }catch(_){if(box.isConnected&&id===owner){box.innerHTML='Could not load your transactions.'+button('Retry','history');bind(box);}}
  finally{clearTimeout(deadline);}
 }
 window.renderProfile=async()=>{
  const ticket=++epoch;setNav('profile');
  document.getElementById('screen').innerHTML=`<main data-profile-page class="profile-page">
  <div class="identity-heading"><h1>Profile</h1><button aria-label="Go to settings" data-profile-action="settings">${badge(7)}</button></div>
  <section class="identity-block" aria-label="Your profile">
   <div id="profilePortrait"></div><div><h2 id="profileDisplayName">NENE AI Creator</h2>
   <span id="profileEmail"></span><span id="profileStatus" role="status">Checking profile…</span>
   <button class="edit-name" data-profile-action="name">Edit profile</button></div>
  </section>
  <section class="gold-wallet" aria-label="Video credits">
   <div>${badge(6)}<span>Available credits</span><strong id="profileAmount">—</strong><span hidden id="profilePaidBalance"></span></div>
   ${window.NENE_PLAY_PAYMENT_SURFACE === true ? "" : '<button data-profile-action="credits">Buy credits</button>'}
   <button data-profile-action="history">Transaction history ›</button>
  </section>
  <section class="library-totals" aria-label="Saved creations">
   ${[['videos','Videos'],['photos','Pictures'],['characters','Characters']].filter(([k])=>k!=='photos'||window.NENE_PHOTO_DESIGN_PREVIEW===true).map(([key,title])=>`<button data-profile-action="${key}"><strong data-count="${key}">—</strong>${title}</button>`).join('')}
  </section>
  <h2 id="profile-settings-heading" tabindex="-1">Settings &amp; support</h2>
  <div class="profile-groups">${groups.map(([label,items,action],index)=>{
    const title=badge(index)+esc(label)+'<span aria-hidden="true">›</span>';
    return items?`<details class="profile-group"><summary>${title}</summary><div class="profile-group-content">${items.map(settingRow).join('')}</div></details>`:`<button class="direct-setting" data-profile-action="${action}">${title}</button>`;
  }).join('')}</div>
  <div class="profile-session-footer"><button class="leave-profile" data-profile-action="signout" disabled><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 3H3v18h8M8 12h13m-5-5 5 5-5 5"/></svg>Sign out</button></div></main>`;
  bind(document.querySelector('[data-profile-page]'));
  let id=null;try{id=await window.neneAuthGetUserId?.();}catch(_){}
  if(ticket!==epoch||!document.querySelector('[data-profile-page]'))return;
  owner=id;
  const page=document.querySelector('[data-profile-page]');
  const current=()=>page.isConnected && epoch===ticket && owner===id;
  const status=page.querySelector('#profileStatus');
  const balance=page.querySelector('#profilePaidBalance');
  const showAmount=()=>{page.querySelector('#profileAmount').textContent=id&&Number.isFinite(window.NENE_PAID_WALLET)?window.NENE_PAID_WALLET.toLocaleString():'—';};
  showAmount();
  new MutationObserver(showAmount).observe(balance,{childList:true});
  const paint=value=>{
   page.querySelector('#profileDisplayName').textContent=value.displayName||'NENE AI Creator';
   paintPhoto(value);
  };
  paint(read());
  page.querySelector('[data-profile-action=signin]').textContent=id?'Manage account':'Sign in / Create account';
  page.querySelector('[data-profile-action=signout]').disabled=!id;
  page.querySelector('.leave-profile').hidden=!id;
  if(!id){const edit=page.querySelector('.edit-name');edit.textContent='Sign in';edit.onclick=()=>act('signin');status.textContent='Sign in to create';balance.textContent='Video credits: unavailable';return;}
  void window.neneFeedback?.mountOwnerEntry(page,id);
  const controllerStats=new AbortController();
  const statsTimeout=setTimeout(()=>controllerStats.abort(),18000);
  counts(page,id,current,controllerStats.signal).finally(()=>clearTimeout(statsTimeout));
  const retry=document.createElement('button');
  retry.type='button';retry.className='btn';retry.textContent='Reconnect';retry.hidden=true;
  status.after(retry);
  let synced=false;
  window.neneAuthGetAccountToken?.().then(token=>{
   if(!current()||!token)return;
   const bytes=atob(token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/'));
   const claims=JSON.parse(new TextDecoder().decode(Uint8Array.from(bytes,c=>c.charCodeAt(0))));
   if(claims.sub===id&&typeof claims.email==='string')page.querySelector('#profileEmail').textContent=claims.email;
  }).catch(()=>{});
  async function reconnect(attempt=0){
   if(!current())return;
   retry.hidden=true;
   status.textContent='Connecting to your account…';
   const controller=new AbortController();
   const deadline=setTimeout(()=>controller.abort(),18000);
   try{
    await Promise.all([
     synced?null:api('profile',{signal:controller.signal},id).then(result=>{
      if(!current())return;
      const value=fromServer(result.profile,read());saveLocal(value);paint(value);synced=true;
     }).catch(()=>{}),
     Number.isFinite(window.NENE_PAID_WALLET)?null:window.neneRefreshPaidWallet?.({signal:controller.signal})
    ]);
   }finally{clearTimeout(deadline);}
   if(!current())return;
   const hasBalance=Number.isFinite(window.NENE_PAID_WALLET);
   balance.textContent='Video credits: '+(hasBalance?window.NENE_PAID_WALLET:'unavailable');
   if(synced && hasBalance){status.textContent=page.querySelector('#profileEmail').textContent?'':'Synced to your account';return;}
   if(attempt<4 && navigator.onLine!==false){
    status.textContent='Reconnecting to your account…';
    if(!hasBalance)balance.textContent='Video credits: checking…';
    setTimeout(()=>{if(current())void reconnect(attempt+1);},[3000,7000,15000,25000][attempt]);
   }else{
    status.textContent=synced?'Credit balance could not refresh.':'Offline · showing browser copy';
    retry.hidden=false;
    // A real offline-to-online transition can recover without reopening Profile.
    window.removeEventListener('online',onOnline);
    window.addEventListener('online',onOnline,{once:true});
   }
  }
  const onOnline=()=>{if(current())void reconnect();};
  retry.onclick=()=>{window.removeEventListener('online',onOnline);void reconnect();};
  await reconnect();
 };
 async function form(kind){
  if(!await authenticated())return;
  const state=read(), formOwner=owner;
  if(kind==='brand'){
   showModal(`<h2>Brand Kit</h2><p class="subtitle">Saved privately to your account. This is a creative brief; it does not automatically change generated videos.</p><form id="profileForm"><label>Brand name<input class="field" name="name" required maxlength="100"></label><label>Brand colors<input class="field" name="colors" maxlength="150" placeholder="e.g. black and gold"></label><label>Typography<input class="field" name="font" maxlength="100"></label><label>Brand rules<textarea name="rules" maxlength="3000"></textarea></label><button class="btn gold" type="submit">Save brand kit</button></form>${button('Download brand kit','downloadBrand')}${button('Close','close')}`);
   const f=document.getElementById('profileForm');for(const name of ['name','colors','font','rules'])f.elements[name].value=state.brand?.[name]||'';
   f.onsubmit=async e=>{e.preventDefault();if(formOwner!==await window.neneAuthGetUserId?.()){closeModal();toast('Account changed. Open this form again.');return;}owner=formOwner;const next=read();next.brand=Object.fromEntries(new FormData(f));if(await save(next,['brand'])){closeModal();toast('Brand kit saved to your account.');}};
  }else{
   const titles={rating:'Rate NENE AI',problem:'Report a problem',suggestion:'Suggest a feature',abuse:'Report Abuse'};
   showModal(`<h2>${titles[kind]}</h2><p class="notice">Send a private report to NENE AI. It will receive a reference number once stored. Email notifications and response times are not available yet. A pending copy stays in this browser if confirmation fails.</p><form id="profileForm">${kind==='rating'?'<label>Rating<select name="rating" required><option value="">Choose a rating</option><option>1</option><option>2</option><option>3</option><option>4</option><option>5</option></select></label>':''}<label>Your message<textarea name="message" maxlength="5000" required placeholder="Do not include passwords, API keys or card details."></textarea></label><button type="submit" class="btn gold">Send report</button></form>${button('Download saved reports','downloadReports')}${button('Close','close')}`);
   const f=document.getElementById('profileForm');let pending=null,busy=false;
   f.onsubmit=async e=>{e.preventDefault();if(busy)return;if(formOwner!==await window.neneAuthGetUserId?.()){closeModal();toast('Account changed. Open this form again.');return;}owner=formOwner;
    const data=Object.fromEntries(new FormData(f));if(!String(data.message||'').trim())return;
    if(!pending||pending.message!==data.message||String(pending.rating||'')!==String(data.rating||''))pending={request_id:crypto.randomUUID(),kind,message:data.message,...(data.rating?{rating:Number(data.rating)}:{}),createdAt:new Date().toISOString(),status:'pending'};
    const next=read();next.reports=[pending,...(next.reports||[]).filter(item=>item.request_id!==pending.request_id)].slice(0,50);if(!saveLocal(next))return;
    busy=true;f.querySelector('button[type=submit]').disabled=true;
    try{const result=await sendReport(pending,formOwner);closeModal();modal('Report received','Your report is stored securely. Reference: '+result.report.id+'. Email notifications and response times are not available yet.',button('Your reports','reports'));}
    catch(error){toast(error.message+' Your pending draft is saved. Retry to confirm the same report.');}
    finally{busy=false;f.querySelector('button[type=submit]').disabled=false;}
   };
  }bind(document);
 }
 async function act(action){
  if(action==='feedback'){await window.neneFeedback?.open();return;}
  if(action==='feedback-credit'){await window.neneFeedback?.open('credit_recovery');return;}
  if(action==='feedback-usage'){await window.neneFeedback?.open('usage');return;}
  if(action==='settings'){const heading=document.getElementById('profile-settings-heading');heading.focus();heading.scrollIntoView({block:'start'});return;}
  if(action==='videos'||action==='photos'){window.renderCreations(action);return;}
  if(action==='history')return historyView();
  if(action==='notifications')return historyView(true);
  if(action==='close'){closeModal();return;}
  if(action==='signin'){window.neneOpenAuth();return;}
  if(action==='signout'){await window.neneSignOut();window.renderProfile();return;}
  if(action==='create'){closeModal();window.renderCreateHub();return;}
  if(action==='characters'){closeModal();window.openFeature('characters');return;}
  if(action==='jobs'||action==='recovery'){closeModal();window.renderJobCenter();return;}
  if(action==='credits'){window.neneOpenPaidCredits();return;}
  if(action==='terms'){window.location.href='./terms.html';return;}
  if(action==='deleteAccount'){window.location.href='./delete-account.html';return;}
  if(action==='privacyHelp'){window.location.href='./privacy-help.html';return;}
  if(action==='policy'){window.location.href='./privacy.html';return;}
  if(action==='reports'){if(!await authenticated())return;const expectedOwner=owner;let state=read();try{const data=await api('reports',{},expectedOwner);const remote=data.reports||[];state.reports=[...remote,...(state.reports||[]).filter(item=>!remote.some(r=>r.request_id===item.request_id))].slice(0,50);saveLocal(state);}catch(error){toast(error.message+' Showing browser drafts.');}if(owner!==expectedOwner)return;showModal('<h2>Your reports</h2><p class=subtitle>Email notifications are not enabled. Received means stored, not reviewed.</p><div class=list>'+((state.reports||[]).map(r=>'<div class=notice><b>'+esc(({general:'General feedback',rating:'Rating',problem:'Problem',suggestion:'Suggestion',credit_recovery:'Credit recovery',usage:'Usage & fair use',abuse:'Abuse'})[r.category||r.kind]||r.kind)+' · '+esc(r.status||'draft')+'</b><br>'+esc(r.message||r.text)+'<br><small>'+esc(r.id||r.request_id||'Local draft')+'</small>'+(r.has_screenshot&&r.id?'<button class="btn" type="button" data-feedback-own-screenshot="'+esc(r.id)+'">View screenshot</button>':'')+'</div>').join('')||'<p>No reports yet.</p>')+'</div>'+button('Retry pending reports','retryReports')+button('Download saved reports','downloadReports')+button('Close','close'));bind(document);document.querySelectorAll('[data-feedback-own-screenshot]').forEach(b=>b.onclick=()=>window.neneFeedback?.ownScreenshot(b.dataset.feedbackOwnScreenshot));return;}
  if(action==='retryReports'){if(!await authenticated())return;const expectedOwner=owner;try{for(const report of (read().reports||[]).filter(r=>r.status==='pending'&&r.request_id))await sendReport(report,expectedOwner);toast('Pending reports checked.');await act('reports');}catch(error){toast(error.message+' Pending reports are preserved.');}return;}
  if(['rating','problem','suggestion','abuse','brand'].includes(action)){await form(action);return;}
  if(action==='account'){modal('Account & Security','Manage sign-in, password recovery and your account data. Never share your password or reset link with anyone.',button('Your account / Sign in','signin')+button('Account recovery','reset')+button('Edit profile','name')+button('Privacy Center','privacy')+button('Delete account & data','deleteAccount'));return;}
  if(action==='reset'){window.neneOpenAuth('reset');return;}
  if(action==='name'){
   if(!await authenticated())return;showModal(`<h2>Edit profile</h2><p class="subtitle">Saved privately to your account.</p><form id="profileForm"><label>Name<input class="field" name="displayName" maxlength="80" required></label><label>Profile photo<input class="field" type="file" name="photo" accept="image/*"></label><p class="subtitle">Choose a photo from your phone. Larger pictures are resized automatically.</p><p id="profilePhotoError" role="status"></p><button class="btn gold">Save profile</button></form>${button('Close','close')}`);const formOwner=owner;const f=document.getElementById('profileForm');f.elements.displayName.value=read().displayName||'';f.onsubmit=async e=>{e.preventDefault();if(formOwner!==await window.neneAuthGetUserId?.()){closeModal();toast('Account changed. Open this form again.');return;}owner=formOwner;const next=read();next.displayName=f.elements.displayName.value.trim();const file=f.elements.photo.files?.[0];if(file){try{const photo=await prepareProfilePhoto(file);if(formOwner!==await window.neneAuthGetUserId?.()){closeModal();return;}next.photo=photo;}catch(_){document.getElementById('profilePhotoError').textContent='This picture could not be opened. Try a JPG, PNG or WebP copy.';return;}}if(next.displayName&&await save(next,['displayName','photo'])){closeModal();window.renderProfile();toast('Profile saved.');}};bind(document);return;
  }
  if(action==='privacy'){modal('Privacy Center','Account authentication, private generation storage and server authorization protect your account data. Your profile, brand brief and received reports are stored privately on the server. Browser copies and pending report drafts remain on this device. No toggle here can disable server retention or required security controls.',button('Read privacy policy','policy')+button('Privacy help & requests','privacyHelp')+button('Delete account & data','deleteAccount')+button('Download account records','downloadAccount')+button('Download local profile data','downloadData')+button('Clear local profile drafts','clearDrafts'));return;}
  if(action==='downloadAccount'){try{await window.neneDownloadAccountRecords();toast('Account records downloaded. Keep this personal file private. Media files and browser drafts are downloaded separately.');}catch(error){toast(error.message);}return;}
  if(action==='clearDrafts'){if(!await authenticated())return;modal('Clear local profile drafts?','This clears this browser’s cached profile and report drafts. Your synced profile will be restored when you open Profile again. It does not delete your account, server data, credits or videos. Download a copy first if needed.',button('Download local profile data','downloadData')+button('Confirm clear drafts','confirmClear'));return;}
  if(action==='confirmClear'){if(!await authenticated())return;try{localStorage.removeItem(key());closeModal();toast('Local profile drafts cleared.');window.renderProfile();}catch(_){toast('Could not clear local drafts.');}return;}
  if(['downloadData','downloadBrand','downloadReports'].includes(action)){if(!await authenticated())return;const data=read();download(action==='downloadBrand'?(data.brand||{}):action==='downloadReports'?(data.reports||[]):data,'nene-'+action+'.json');return;}
  if(action==='export'){modal('Downloads','Choose a finished video or photo in My Creations to download it.',button('Open My Creations','creations'));return;}
  if(action==='creations'){closeModal();window.renderCreations();return;}
  const info={
   safety:['Safety & Content Controls','Only upload assets you own or have permission to use. Obtain consent for likeness and voice use. Do not create abusive, unlawful or impersonating content. Provider safety checks cannot be disabled here.'],
   disclosure:['AI Content Disclosure','Clearly label AI-generated content when publishing where required by the destination platform or applicable rules. NENE AI does not currently verify provenance metadata or automatically publish disclosure labels.'],
   rights:['Rights & Commercial Use','You must have rights to uploaded images, music, brands and voices. Output rights depend on the provider and the assets used; a paid credit purchase is not a guarantee of copyright or commercial clearance. Review the terms before commercial use.'],
   languages:['Languages & Localization','NENE AI menus are in English. To translate a script or subtitles, open Translate & Dub in AI Studio.'],
   teams:['Teams & Collaboration','Team invitations and shared editing are not connected. Your account does not grant anyone else access. Never share your password to collaborate.'],
   usage:['Usage & Fair Use','Generation requires paid credits and a server-approved price. Requests may be rate limited or queued. Retrying a request does not create a new paid job when the original request is still being resolved. See Generation Center before submitting again.']
  };
  if(info[action])modal(...info[action],action==='safety'?button('Prepare an abuse report','abuse'):action==='rights'?button('Read terms','terms'):action==='usage'?button('Report a fair-use issue','feedback-usage'):'');
 }
 window.neneOpenProfileReports=()=>act('reports');
 // Replace prototype feature routes before the authentication allowlist is installed.
 const original=window.openFeature;
 window.openFeature=function(type){if(['brand','privacy','safety','account'].includes(type))return act(type);return original.apply(this,arguments);};
 window.addEventListener('nene-auth-changed',()=>{const ledger=document.getElementById('profileLedger');if(ledger){ledger.remove();closeModal();}owner=null;epoch++;if(document.querySelector('[data-profile-page]'))window.renderProfile();});
})();
