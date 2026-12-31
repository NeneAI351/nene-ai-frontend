const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),{JSDOM}=require('jsdom');
const source=fs.readFileSync(__dirname+'/../feedback.js','utf8');
const tick=()=>new Promise(r=>setImmediate(r));const settle=async()=>{for(let i=0;i<7;i++)await tick()};
const OWNER='owner',USER='user',RID='11111111-1111-4111-8111-111111111111';
function setup(){
 const dom=new JSDOM('<main id="profile"><div class="profile-groups"><details id="personal" class="profile-group"><summary>Personal information</summary><div class="profile-group-content"></div></details><details class="profile-group"><summary>Help &amp; support</summary><div class="profile-group-content"></div></details></div></main><div id="modal" class="modal"><div id="modalbox"></div></div>',{url:'https://nene.test',runScripts:'outside-only',pretendToBeVisual:true}),w=dom.window,d=w.document,calls=[];
 const state={user:USER,access:{owner:false},fail:false,adminRequests:0,analyticsForbidden:false};
 w.NENE_DIRECTOR_CONFIG={backendUrl:'https://api.test'};
 w.neneAuthGetUserId=async()=>state.user;w.neneAuthGetAccountToken=async()=>'token-for-'+state.user;w.neneRequireAccount=async()=>true;
 w.showModal=html=>{d.getElementById('modalbox').innerHTML=html;d.getElementById('modal').classList.add('show')};w.closeModal=()=>d.getElementById('modal').classList.remove('show');w.toast=()=>{};
 w.fetch=async(url,options)=>{
  const path=new URL(url).pathname;calls.push({path,options});
  const ok=data=>({ok:true,json:async()=>data});
  if(path.endsWith('/support-admin/access'))return ok(state.access);
  if(path.endsWith('/feedback'))return state.fail?{ok:false,status:503,json:async()=>({detail:'Unavailable'})}:ok({report:{id:RID,status:'received'}});
  state.adminRequests++;
  if(path.endsWith('/support-admin/analytics')){
   assert.equal(options.cache,'no-store');assert.equal(options.headers.Authorization,'Bearer token-for-'+OWNER);
   if(state.analyticsForbidden)return {ok:false,status:403,json:async()=>({detail:'Admin expired'})};
   assert.equal(options.method,undefined);
   const period=new URL(url).searchParams.get('period'),n=period==='30d'?30:7;
   return ok({remaining_seconds:60,analytics:{timezone:'Africa/Lagos',start_day:'2026-12-25',through_day:'2026-12-31',as_of:'2026-12-31T06:00:00Z',creation_active_accounts:3,current_app_accounts:8,generation_jobs:11,succeeded_jobs:8,failed_jobs:2,other_jobs:1,credits_consumed:'1420.00',paystack_gross_kobo:'500000',paystack_receipts:1,successful_director_plans:2,charged_photo_edits:3,paid_editor_exports:1,charged_translations:0,daily:Array.from({length:n},(_,i)=>({day:'2026-12-'+String(i+1).padStart(2,'0'),jobs:i===0?11:0,succeeded:i===0?8:0,failed:i===0?2:0,other:i===0?1:0,active:3,credits:'1420.00',revenue_kobo:'500000'}))}});
  }

  if(path.endsWith('/search')){assert.equal(options.method,'POST');return ok({reports:[{id:RID,category:'problem',status:'received',preview:'<img src=x onerror=alert(1)>',created_at:'2026-12-28T00:00:00Z'}],counts:{received:1},has_more:false,remaining_seconds:60})}
  if(path.endsWith(RID)&&options.method==='PATCH')return ok({report:{id:RID,status:'reviewing'},remaining_seconds:60});
  if(path.endsWith(RID))return ok({report:{id:RID,category:'problem',status:'received',message:'<script>bad()</script>',created_at:'2026-12-28T00:00:00Z',rating:2},remaining_seconds:60});
  throw Error('Unexpected request '+path);
 };
 w.eval(source);
 const click=async text=>{const target=[...d.querySelectorAll('button')].find(b=>b.textContent.trim()===text);assert.ok(target,text);target.click();await settle()};
 const submit=async()=>{d.querySelector('#neneFeedbackBody form').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));await settle()};
 return {w,d,state,calls,click,submit,close:()=>dom.window.close(),mount:async()=>w.neneFeedback.mountOwnerEntry(d.getElementById('profile'),state.user)};
}
test('ordinary profile never shows private dashboard and submits private feedback with no email or price action',async()=>{
 const t=setup();try{
  await t.mount();assert.equal(t.d.querySelector('[data-feedback-admin]'),null);
  await t.w.neneFeedback.open('credit_recovery');await settle();
  t.d.querySelector('textarea').value='Please review my failed generation';
  t.state.fail=true;await t.submit();
  const first=JSON.parse(t.calls.find(c=>c.path.endsWith('/feedback')).options.body);
  t.state.fail=false;await t.submit();
  const second=JSON.parse(t.calls.filter(c=>c.path.endsWith('/feedback'))[1].options.body);
  assert.equal(first.request_id,second.request_id);assert.deepEqual(first,second);
  assert.equal(first.category,'credit_recovery');assert.equal(first.screenshot,null);
  assert.match(t.d.getElementById('modalbox').textContent,/Feedback received/);
  assert.ok(!JSON.stringify(first).includes('email'));
  assert.equal(t.state.adminRequests,0);
 }finally{t.close()}
});
test('owner entry relies on server; locked admin never loads reports before verification',async()=>{
 const t=setup();try{
  t.state.user=OWNER;t.state.access={owner:true,setup:'ready',factor_id:RID,unlocked:false};
  await t.mount();assert.ok(t.d.querySelector('#personal .profile-group-content [data-feedback-admin]'));
  t.d.querySelector('[data-feedback-admin]').click();await settle();
  assert.equal(t.state.adminRequests,0);
  t.w.neneSupportMfaVerify=async (owner,id,code)=>{assert.equal(owner,OWNER);assert.equal(id,RID);assert.equal(code,'123456');t.state.access={owner:true,setup:'ready',factor_id:RID,unlocked:true,remaining_seconds:60}};
  t.d.querySelector('#neneFeedbackBody input').value='123456';await t.submit();
  assert.equal(t.state.adminRequests,1);assert.match(t.d.getElementById('modalbox').textContent,/Feedback Dashboard/);
  assert.equal(t.d.querySelector('img[src=x]'),null,'report text is not HTML');
  await t.click('Open report ›');assert.match(t.d.getElementById('modalbox').textContent,/<script>bad\(\)<\/script>/);assert.equal(t.d.querySelector('#modalbox script'),null);
  t.d.querySelector('#neneFeedbackBody select').value='reviewing';await t.click('Update status');
  assert.ok(t.calls.some(c=>c.options.method==='PATCH'));
  t.state.user=USER;t.w.dispatchEvent(new t.w.Event('nene-auth-changed'));await settle();
  assert.doesNotMatch(t.d.getElementById('modalbox').textContent,/bad\(\)|Feedback report/);
 }finally{t.close()}
});
test('newly verified authenticator does not expose admin records before out-of-band activation',async()=>{
 const t=setup();try{
  t.state.user=OWNER;t.state.access={owner:true,setup:'enroll',unlocked:false};await t.mount();t.d.querySelector('[data-feedback-admin]').click();await settle();
  t.w.neneSupportMfaEnroll=async owner=>{assert.equal(owner,OWNER);return {id:RID,totp:{secret:'PRIVATE_SETUP_KEY',qr_code:'data:image/svg+xml;utf8,<svg/>'}}};
  await t.click('Set up authenticator');assert.match(t.d.getElementById('modalbox').textContent,/PRIVATE_SETUP_KEY/);
  t.w.neneSupportMfaVerify=async()=>{t.state.access={owner:true,setup:'activation_required',unlocked:false}};
  t.d.querySelector('#neneFeedbackBody input').value='123456';await t.submit();
  assert.match(t.d.getElementById('modalbox').textContent,/dashboard stays locked/);
  assert.doesNotMatch(t.d.getElementById('modalbox').textContent,/PRIVATE_SETUP_KEY/);
  assert.equal(t.state.adminRequests,0);
 }finally{t.close()}
});
test('header assistant opens only two private feedback choices, no network calls until a report is submitted',async()=>{
 const t=setup();try{
  const header=t.d.createElement('button');header.id='neneAssistantHeader';t.d.body.prepend(header);
  t.w.eval(fs.readFileSync(__dirname+'/../creation-assistant.js','utf8'));
  assert.match(header.querySelector('source').getAttribute('srcset'),/nene-guide-wink/);
  header.click();await settle();
  assert.match(t.d.querySelector('#neneFeedbackBody').textContent,/How can I help/);
  assert.deepEqual([...t.d.querySelectorAll('.nene-assistant-choices button')].map(b=>b.textContent),['Make a complaint','Leave a review']);
  assert.equal(t.calls.length,0);
  await t.click('Make a complaint');assert.equal(t.d.querySelector('form select').value,'problem');
  t.d.querySelector('textarea').value='A test complaint';await t.submit();
  const complaint=JSON.parse(t.calls.at(-1).options.body);assert.equal(complaint.category,'problem');assert.equal(complaint.rating,null);
  assert.equal(t.state.adminRequests,0);
  header.click();await settle();await t.click('Leave a review');
  assert.equal(t.d.querySelector('form select').value,'rating');t.d.querySelector('textarea').value='A test review';
  t.d.querySelector('[aria-label="5 out of 5 stars"]').click();await t.submit();
  const review=JSON.parse(t.calls.at(-1).options.body);assert.equal(review.category,'rating');assert.equal(review.rating,5);assert.equal(t.state.adminRequests,0);
 }finally{t.close();}
});
test('assistant back closes form to menu, unauthenticated choice requires sign-in before private feedback',async()=>{
 const t=setup();try{
  let requires=0;t.w.neneRequireAccount=async()=>{requires++;return true};
  t.w.neneFeedback.openAssistant();await t.click('Make a complaint');
  assert.equal(requires,1);assert.equal(t.d.querySelector('form select').value,'problem');
  t.d.querySelector('[aria-label="Back to NENE AI Assistant"]').click();await settle();assert.ok(t.d.querySelector('.nene-assistant-choices'));
  t.w.neneRequireAccount=async()=>{requires++;return false};t.state.user=null;
  await t.click('Leave a review');assert.equal(requires,2);assert.equal(t.d.querySelector('#neneFeedbackBody form'),null);assert.equal(t.calls.length,0);
 }finally{t.close();}
});

test('owner analytics opens only after step-up and loads privately on demand; chart and period controls work',async()=>{
 const t=setup();try{
  t.state.user=OWNER;t.state.access={owner:true,setup:'ready',factor_id:RID,unlocked:false};
  await t.mount();t.d.querySelector('[data-feedback-admin]').click();await settle();
  assert.equal(t.calls.filter(c=>c.path.endsWith('/analytics')).length,0);
  assert.ok(![...t.d.querySelectorAll('button')].some(b=>b.textContent.includes('owner analytics')));
  t.w.neneSupportMfaVerify=async()=>{t.state.access={owner:true,setup:'ready',factor_id:RID,unlocked:true,remaining_seconds:60}};
  t.d.querySelector('#neneFeedbackBody input').value='123456';await t.submit();
  assert.equal(t.calls.filter(c=>c.path.endsWith('/analytics')).length,0);
  await t.click('View owner analytics');
  assert.equal(t.calls.filter(c=>c.path.endsWith('/analytics')).length,1);
  assert.match(t.d.getElementById('modalbox').textContent,/₦5,000.00/);
  assert.equal(t.d.querySelectorAll('.nene-analytics-day').length,7);
  const chart=t.d.querySelector('[aria-label="Analytics chart"]');chart.value='revenue_kobo';chart.dispatchEvent(new t.w.Event('change'));
  assert.match(t.d.querySelector('.nene-analytics-day').textContent,/₦5,000.00/);
  const period=t.d.querySelector('[aria-label="Analytics period"]');period.value='30d';period.dispatchEvent(new t.w.Event('change'));await settle();
  assert.equal(t.d.querySelectorAll('.nene-analytics-day').length,30);
  t.state.analyticsForbidden=true;await t.click('Refresh');assert.equal(t.d.querySelector('.nene-analytics-results'),null);
  assert.ok(!t.d.getElementById('modal').classList.contains('show'));
 }finally{t.close()}
});
test('owner analytics removes private aggregate data when account changes; back preserves reports',async()=>{
 const t=setup();try{
  t.state.user=OWNER;t.state.access={owner:true,setup:'ready',factor_id:RID,unlocked:true,remaining_seconds:60};
  await t.mount();t.d.querySelector('[data-feedback-admin]').click();await settle();await t.click('View owner analytics');
  await t.click('Back to feedback dashboard');assert.match(t.d.getElementById('modalbox').textContent,/Feedback Dashboard/);
  await t.click('View owner analytics');assert.ok(t.d.querySelector('.nene-analytics-grid'));
  t.state.user=USER;t.w.dispatchEvent(new t.w.Event('nene-auth-changed'));await settle();
  assert.equal(t.d.querySelector('.nene-analytics-grid'),null);
 }finally{t.close()}
});
