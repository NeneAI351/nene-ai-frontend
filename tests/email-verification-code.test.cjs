const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),{JSDOM}=require('jsdom');
const source=fs.readFileSync(__dirname+'/../auth.js','utf8');
const email='tester@example.invalid',password='SecurePass!123',token='01728394',user={id:'account',email},session={user,access_token:'test-session'};
const tick=()=>new Promise(r=>setImmediate(r));
function setup(options={}) {
 const dom=new JSDOM('<div class="app"><header><button id="neneAuthHeaderButton"></button></header><div id="screen"></div><div class="bottom"></div><div id="neneWelcomeGate"><p id="neneEntryStatusText"></p></div><div id="modal"></div></div>',{url:options.pageUrl||'https://nene.test',runScripts:'outside-only'}),w=dom.window,d=w.document;
 const calls=[],synced=[];let authEvent,homeCount=0;
 const state={session:options.initialSession||null,sessionError:options.sessionError||null,verifyError:null,resendError:null,signupError:null,signinError:null,updateError:null};
 w.NENE_INSTALLED_ENTRY=!!options.installed;
 if(options.installed)d.documentElement.dataset.neneAuthGate='checking';
 w.renderHome=()=>{homeCount++};
 w.NENE_AUTH_CONFIG={supabaseUrl:'https://auth.test',supabaseAnonKey:'fake-public-key',redirectTo:options.redirectTo||'https://nene.test/'};
 w.neneAccountSetup={version:'test-version',sync:async s=>{synced.push(s)},require:async()=>true};
 w.showModal=html=>{d.querySelector('#modal').innerHTML=html};
 w.closeModal=()=>{d.querySelector('#modal').innerHTML=''};
 const auth={
  onAuthStateChange:callback=>{authEvent=callback;return {data:{subscription:{}}}},
  getSession:async()=>({data:{session:state.session},error:state.sessionError}),
  getUser:async accessToken=>{calls.push(["getUser",accessToken]);return options.invalidCallback?{error:{message:"invalid token"},data:{user:null}}:{error:null,data:{user:state.session?.user}}},
  resetPasswordForEmail:async (address,options)=>{calls.push(['reset',address,options]);return {error:null,data:{}}},
  updateUser:async payload=>{calls.push(['update',payload]);return {error:state.updateError,data:{user:state.session?.user}}},
  signOut:async()=>{state.session=null;authEvent?.('SIGNED_OUT',null);return {error:null}},
  signUp:async payload=>{calls.push(['signup',payload]);return {error:state.signupError,data:{user,session:null}}},
  resend:async payload=>{calls.push(['resend',payload]);return {error:state.resendError,data:{}}},
  verifyOtp:async payload=>{calls.push(['verify',payload]);if(state.verifyError)return {error:state.verifyError};state.session=session;return {error:null,data:{user,session}}},
  signInWithPassword:async payload=>{calls.push(['signin',payload]);if(state.signinError)return {error:state.signinError};state.session=session;if(options.savedStorage) options.savedStorage.session=JSON.stringify(session);return {error:null,data:{user,session}}}
 };
 w.supabase={createClient:(_url,_key,config)=>{
  assert.equal(config.auth.persistSession,true);
  assert.equal(config.auth.autoRefreshToken,true);
  assert.equal(config.auth.storage,w.localStorage);
  if(options.savedStorage?.session)state.session=JSON.parse(options.savedStorage.session);
  return {auth};
 }};
 w.eval(source);
 const set=(id,value)=>{d.getElementById(id).value=value};
 const submit=async()=>{d.getElementById('neneAuthForm').dispatchEvent(new w.Event('submit',{cancelable:true,bubbles:true}));await tick();await tick()};
 const message=()=>d.getElementById('neneAuthMessage').textContent;
 return {w,d,state,calls,synced,set,submit,message,homeCount:()=>homeCount,emit:(event,sess)=>{state.session=sess;authEvent(event,sess)},notify:(event,sess)=>authEvent(event,sess),close:()=>dom.window.close()};
}
test('signup preserves password and terms, opens code form without resending, verified session syncs agreement', async()=>{
 const t=setup();try{
  t.w.neneOpenAuth('signup');t.set('neneAuthEmail',email);t.set('neneAuthPassword',password);
  await t.submit();assert.equal(t.calls.length,0);assert.match(t.message(),/accept/);
  t.d.getElementById('neneSignupAgreement').checked=true;await t.submit();
  assert.equal(t.calls.length,1);assert.equal(t.calls[0][0],'signup');
  assert.equal(t.calls[0][1].password,password);assert.equal(t.calls[0][1].options.data.nene_terms_accepted,true);
  assert.equal(t.d.getElementById('neneAuthEmail').value,email);assert.ok(!t.d.getElementById('neneAuthPassword'));
  assert.equal(t.d.getElementById('neneResendVerification').disabled,true);
  assert.equal(t.d.getElementById('neneVerificationCode').maxLength,8);
  for(const bad of ['12','172839','123456789','1234567x']){t.set('neneVerificationCode',bad);await t.submit();assert.equal(t.calls.length,1);assert.match(t.message(),/eight-digit/);}
  t.set('neneVerificationCode',token);await t.submit();
  assert.equal(t.calls.length,2);assert.deepEqual(JSON.parse(JSON.stringify(t.calls[1])),['verify',{email,token,type:'email'}]);
  assert.ok(t.synced.includes(session));assert.match(t.message(),/email is verified/);
 }finally{t.close()}
});
test('existing unverified account can resend once and test invalid code safely',async()=>{
 const t=setup();try{
  t.w.neneOpenAuth('signin');t.set('neneAuthEmail',email);t.set('neneAuthPassword',password);
  assert.equal(t.d.getElementById('neneOpenVerification').hidden,true);
  t.state.signinError={code:'email_not_confirmed'};await t.submit();
  assert.equal(t.d.getElementById('neneOpenVerification').hidden,false);
  t.d.getElementById('neneOpenVerification').click();t.calls.length=0;
  assert.equal(t.d.getElementById('neneAuthEmail').value,email);
  t.d.getElementById('neneResendVerification').click();t.d.getElementById('neneResendVerification').click();await tick();
  assert.equal(t.calls.length,1);assert.deepEqual(JSON.parse(JSON.stringify(t.calls[0])),['resend',{type:'signup',email,options:{emailRedirectTo:'https://nene.test/'}}]);
  assert.match(t.message(),/new confirmation email/);assert.equal(t.d.getElementById('neneResendVerification').disabled,true);
  t.state.verifyError={code:'otp_expired',message:'Token has expired'};t.set('neneVerificationCode',token);await t.submit();
  assert.match(t.message(),/incorrect or expired/);assert.equal(t.state.session,null);assert.equal(t.synced.length,0);
 }finally{t.close()}
});
test('rate limiting remains in place and password sign-in still works',async()=>{
 const t=setup();try{
  t.w.neneOpenAuth('verify',email);t.state.resendError={status:429,code:'over_email_send_rate_limit'};
  t.d.getElementById('neneResendVerification').click();await tick();
  assert.match(t.message(),/wait a minute/);assert.equal(t.d.getElementById('neneResendVerification').disabled,true);
  t.w.neneOpenAuth('signin');t.set('neneAuthEmail',email);t.set('neneAuthPassword',password);
  t.state.signinError={code:'email_not_confirmed'};await t.submit();assert.match(t.message(),/Confirm your email/);
  t.state.signinError=null;await t.submit();assert.match(t.message(),/signed in/);assert.ok(t.synced.includes(session));
 }finally{t.close()}
});

test('installed-app entry waits for session restoration; anonymous app sees welcome, public web does not',async()=>{
 const cases=[{installed:true,expected:'welcome'},{installed:true,initialSession:session,expected:undefined},{installed:false,expected:undefined},{installed:true,sessionError:Error('offline'),expected:'retry'}];
 for(const opts of cases){const t=setup(opts);try{await tick();await tick();
  assert.equal(t.d.documentElement.dataset.neneAuthGate,opts.expected);
  assert.equal(t.d.querySelector('#screen').hasAttribute('inert'),!!opts.expected);
  assert.equal(t.d.querySelector('#neneAuthHeaderButton').textContent,opts.initialSession?'Account':opts.sessionError?'':'Sign in');
  assert.equal(t.calls.length,0);
 }finally{t.close()}}
});
test('a verified signup confirmation callback releases welcome without password and synchronizes agreement',async()=>{
 const t=setup({installed:true});try{
  await tick();await tick();assert.equal(t.d.documentElement.dataset.neneAuthGate,'welcome');
  t.w.neneOpenAuth('verify',email);
  t.emit('SIGNED_IN',session);await tick();await new Promise(r=>setTimeout(r,15));
  assert.equal(t.d.documentElement.dataset.neneAuthGate,undefined);
  assert.equal(t.d.querySelector('#screen').hasAttribute('inert'),false);
  assert.equal(t.d.getElementById('neneAuthForm'),null);assert.ok(t.synced.includes(session));
  assert.equal(t.calls.length,0,'no second password sign-in');
 }finally{t.close()}
});
test('password-reset request does not sign in; verified recovery keeps dashboard gated until password update succeeds',async()=>{
 const t=setup({installed:true});try{
  await tick();t.w.neneOpenAuth('reset');t.set('neneAuthEmail',email);await t.submit();
  assert.equal(t.calls[0][0],'reset');assert.equal(t.state.session,null);
  assert.equal(t.d.documentElement.dataset.neneAuthGate,'welcome');
  t.emit('PASSWORD_RECOVERY',session);await new Promise(r=>setTimeout(r,15));
  assert.equal(t.d.documentElement.dataset.neneAuthGate,'recovery');
  assert.equal(t.d.querySelector('.nene-auth-entry').dataset.mode,'update');
  assert.equal(await t.w.neneRequireAccount(),false);
  t.set('neneAuthPassword','short');await t.submit();assert.equal(t.calls.filter(x=>x[0]==='update').length,0);
  t.state.updateError={message:'Failed update'};t.set('neneAuthPassword',password);await t.submit();
  assert.equal(t.d.documentElement.dataset.neneAuthGate,'recovery');assert.equal(t.homeCount(),0);
  t.state.updateError=null;t.set('neneAuthPassword',password);await t.submit();
  assert.equal(t.d.documentElement.dataset.neneAuthGate,undefined);
  assert.match(t.message(),/password has been updated/);assert.ok(t.synced.includes(session));
  await new Promise(r=>setTimeout(r,920));assert.equal(t.homeCount(),1);
  assert.equal(t.calls.filter(x=>x[0]==='signin').length,0,'no second login');
 }finally{t.close()}
});
test('sign-out from installed app returns to welcome without changing public site behavior',async()=>{
 const t=setup({installed:true,initialSession:session});try{await tick();await tick();assert.equal(t.d.documentElement.dataset.neneAuthGate,undefined);await t.w.neneSignOut();assert.equal(t.d.documentElement.dataset.neneAuthGate,'welcome');assert.equal(t.state.session,null);}finally{t.close()}
});
test('installed entry detection leaves normal browser public and recognizes TWA or standalone app',()=>{
 const html=fs.readFileSync(__dirname+'/../index.html','utf8');
 const inline=html.match(/<script>([\s\S]*?)<\/script>/)[1];
 for(const mode of ['browser','standalone','fullscreen','twa']){
  const dom=new JSDOM('<html></html>',{url:'https://nene.test',runScripts:'outside-only',...(mode==='twa'?{referrer:'android-app://com.neneai.app/'}:{})});
  const w=dom.window;w.matchMedia=q=>({matches:q==='(display-mode: '+mode+')'});w.eval(inline);
  assert.equal(w.NENE_INSTALLED_ENTRY,mode!=='browser');assert.equal(w.document.documentElement.dataset.neneAuthGate,mode==='browser'?undefined:'checking');dom.window.close();
 }
});

test('signup keeps required consent and linked paid-credit and refund terms without repeating the policy on the form',()=>{
 const t=setup();try{
  t.w.neneOpenAuth('signup');
  const entry=t.d.querySelector('.nene-auth-entry');
  assert.doesNotMatch(entry.textContent,/Generation requires paid credits|change-of-mind cash refunds/);
  assert.equal(entry.querySelector('#neneSignupAgreement').required,true);
  assert.equal(entry.querySelector('#neneSignupAgreement').checked,false);
  assert.ok(entry.querySelector('a[href="./terms.html"]'));
  const policy=fs.readFileSync(__dirname+'/../terms.html','utf8');
  assert.match(policy,/require purchased credits/); assert.match(policy,/change-of-mind cash refunds are not offered/);
  assert.match(policy,/reserved credits are restored/);
 }finally{t.close()}
});

test('production password recovery uses the pre-approved explicit index path, not the installed app link',async()=>{
 const t=setup({installed:true,pageUrl:'https://neneai.app/',redirectTo:'https://neneai.app/'});
 try{
  await tick();t.w.neneOpenAuth('reset');t.set('neneAuthEmail',email);await t.submit();
  assert.equal(t.calls[0][0],'reset');assert.equal(t.calls[0][2].redirectTo,'https://neneai.app/index.html');
  assert.equal(t.state.session,null);assert.equal(t.d.documentElement.dataset.neneAuthGate,'welcome');
  t.w.neneOpenAuth('signup');t.set('neneAuthEmail',email);t.set('neneAuthPassword',password);
  t.d.getElementById('neneSignupAgreement').checked=true;await t.submit();
  assert.equal(t.calls[1][1].options.emailRedirectTo,'https://neneai.app/');
 }finally{t.close()}
});
test('non-production recovery retains its configured redirect',async()=>{
 const t=setup({pageUrl:'https://nene.test/',redirectTo:'https://nene.test/recovery'});
 try{await tick();t.w.neneOpenAuth('reset');t.set('neneAuthEmail',email);await t.submit();assert.equal(t.calls[0][2].redirectTo,'https://nene.test/recovery');}
 finally{t.close()}
});

test('recovery link opens reset even when SDK recovery event was missed',async()=>{
 const t=setup({pageUrl:'https://neneai.app/index.html#access_token=test-session&type=recovery',initialSession:session});
 try {await tick();await tick();
  assert.equal(t.d.documentElement.dataset.neneAuthGate,'recovery');
  assert.equal(t.d.querySelector('.nene-auth-entry').dataset.mode,'update');
  assert.deepEqual(t.calls[0],['getUser','test-session']);
  assert.equal(await t.w.neneRequireAccount(),false);
  assert.equal(await t.w.neneAuthGetAccessToken(),null);
  t.set('neneAuthPassword',password);await t.submit();
  assert.match(t.message(),/password has been updated/);
  assert.equal(t.d.documentElement.dataset.neneAuthGate,undefined);
 }finally{t.close()}
});
test('unrelated existing session cannot be used to redeem a mismatched recovery URL',async()=>{
 const t=setup({pageUrl:'https://neneai.app/index.html#access_token=unrelated&type=recovery',initialSession:session});
 try{await tick();await tick();
  assert.equal(t.d.querySelector('.nene-auth-entry').dataset.mode,'reset');
  assert.match(t.message(),/could not be verified/);
  assert.equal(t.calls.length,0);
  assert.equal(t.state.session,session);
 }finally{t.close()}
});
test('matching callback token rejected by auth server does not unlock reset form',async()=>{
 const t=setup({installed:true,pageUrl:'https://neneai.app/index.html#access_token=test-session&type=recovery',initialSession:session,invalidCallback:true});
 try{await tick();await tick();
  assert.equal(t.d.querySelector('.nene-auth-entry').dataset.mode,'reset');
  assert.match(t.message(),/could not be verified/);
  assert.equal(t.calls.filter(x=>x[0]==='update').length,0);
 }finally{t.close()}
});
test('reset email code stays in the app and uses recovery verification, not ordinary verification',async()=>{
 const t=setup({installed:true});
 try {await tick();t.w.neneOpenAuth('reset');t.set('neneAuthEmail',email);await t.submit();
  assert.equal(t.d.querySelector('.nene-auth-entry').dataset.mode,'reset-code');
  assert.equal(t.d.getElementById('neneAuthEmail').value,email);
  assert.equal(t.d.getElementById('neneRecoveryCode').maxLength,8);
  for(const invalid of ['12','123456','123456789','1234567x']){
    t.set('neneRecoveryCode',invalid);await t.submit();assert.equal(t.calls.length,1);
  }
  t.state.verifyError={code:'otp_expired',message:'Token expired'};
  t.set('neneRecoveryCode',token);await t.submit();
  assert.match(t.message(),/incorrect or expired/);
  assert.equal(t.state.session,null);
  assert.equal(t.d.documentElement.dataset.neneAuthGate,'welcome');
  t.state.verifyError=null;t.set('neneRecoveryCode',token);await t.submit();
  assert.deepEqual(JSON.parse(JSON.stringify(t.calls.at(-1))),['verify',{email,token,type:'recovery'}]);
  assert.equal(t.d.querySelector('.nene-auth-entry').dataset.mode,'update');
  assert.equal(t.d.documentElement.dataset.neneAuthGate,'recovery');
  assert.equal(await t.w.neneRequireAccount(),false);
  assert.equal(await t.w.neneAuthGetAccessToken(),null);
  assert.equal(t.calls.filter(x=>x[0]==='update').length,0);
  t.set('neneAuthPassword',password);await t.submit();
  assert.match(t.message(),/password has been updated/);
  assert.equal(t.d.documentElement.dataset.neneAuthGate,undefined);
  assert.equal(t.calls.filter(x=>x[0]==='signin').length,0);
 }finally{t.close()}
});
test('reset-code fallback refuses mismatched account and allows requesting a fresh link',async()=>{
 const t=setup({installed:true});
 try{await tick();t.w.neneOpenAuth('reset','different@example.invalid');t.d.getElementById('neneOpenResetCode').click();
  assert.equal(t.d.querySelector('.nene-auth-entry').dataset.mode,'reset-code');
  t.set('neneRecoveryCode',token);await t.submit();
  assert.equal(t.d.querySelector('.nene-auth-entry').dataset.mode,'reset-code');
  assert.equal(t.calls.filter(x=>x[0]==='update').length,0);
  t.d.getElementById('neneRequestNewReset').click();
  assert.equal(t.d.querySelector('.nene-auth-entry').dataset.mode,'reset');
 }finally{t.close()}
});

test('a password sign-in saves the session on this app and restores it on reopen',async()=>{
 const savedStorage={};const first=setup({installed:true,savedStorage});
 try{await tick();first.w.neneOpenAuth('signin');first.set('neneAuthEmail',email);first.set('neneAuthPassword',password);await first.submit();
  assert.match(first.message(),/signed in/);assert.ok(savedStorage.session);
 }finally{first.close()}
 const reopened=setup({installed:true,savedStorage});
 try{await tick();await tick();assert.equal(reopened.d.documentElement.dataset.neneAuthGate,undefined);
  assert.equal(reopened.d.querySelector('#neneAuthHeaderButton').textContent,'Account');
  assert.equal(reopened.calls.filter(x=>x[0]==='signin').length,0);
 }finally{reopened.close()}
});


test('a failed startup session check retries in place once connectivity returns',async()=>{
 const t=setup({installed:true,sessionError:Error('temporary offline')});try{
  await tick();await tick();assert.equal(t.d.documentElement.dataset.neneAuthGate,'retry');
  t.state.sessionError=null;t.state.session=session;
  t.w.dispatchEvent(new t.w.Event('online'));await tick();await tick();
  assert.equal(t.d.documentElement.dataset.neneAuthGate,undefined);
  assert.equal(t.d.getElementById('neneAuthHeaderButton').textContent,'Account');
  assert.equal(t.calls.filter(c=>c[0]==='signin').length,0);
 }finally{t.close()}
});

test('a late empty initial-session notification cannot undo successful restoration',async()=>{
 const t=setup({installed:true,initialSession:session});try{
  await tick();await tick();assert.equal(t.d.documentElement.dataset.neneAuthGate,undefined);
  t.notify('INITIAL_SESSION',null);await tick();
  assert.equal(t.d.documentElement.dataset.neneAuthGate,undefined);
  assert.equal(t.d.getElementById('neneAuthHeaderButton').textContent,'Account');
  t.emit('SIGNED_OUT',null);await tick();assert.equal(t.d.documentElement.dataset.neneAuthGate,'welcome');
 }finally{t.close()}
});

test('recovering from a temporary failure does not unlock a missing or revoked session',async()=>{
 const t=setup({installed:true,sessionError:Error('temporary offline')});try{
  await tick();await tick();t.state.sessionError=null;t.state.session=null;
  t.w.dispatchEvent(new t.w.Event('online'));await tick();await tick();
  assert.equal(t.d.documentElement.dataset.neneAuthGate,'welcome');
  assert.equal(await t.w.neneAuthGetAccessToken(),null);
 }finally{t.close()}
});
