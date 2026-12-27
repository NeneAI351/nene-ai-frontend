const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),{JSDOM}=require('jsdom');
const source=fs.readFileSync(__dirname+'/../auth.js','utf8');
const email='tester@example.invalid',password='SecurePass!123',token='01728394',user={id:'account',email},session={user,access_token:'test-session'};
const tick=()=>new Promise(r=>setImmediate(r));
function setup() {
 const dom=new JSDOM('<button id="neneAuthHeaderButton"></button><div id="modal"></div>',{url:'https://nene.test',runScripts:'outside-only'}),w=dom.window,d=w.document;
 const calls=[],synced=[];
 const state={session:null,verifyError:null,resendError:null,signupError:null,signinError:null};
 w.NENE_AUTH_CONFIG={supabaseUrl:'https://auth.test',supabaseAnonKey:'fake-public-key',redirectTo:'https://nene.test/'};
 w.neneAccountSetup={version:'test-version',sync:async s=>{synced.push(s)},require:async()=>true};
 w.showModal=html=>{d.querySelector('#modal').innerHTML=html};
 w.closeModal=()=>{d.querySelector('#modal').innerHTML=''};
 const auth={
  onAuthStateChange:()=>({data:{subscription:{}}}),
  getSession:async()=>({data:{session:state.session},error:null}),
  signUp:async payload=>{calls.push(['signup',payload]);return {error:state.signupError,data:{user,session:null}}},
  resend:async payload=>{calls.push(['resend',payload]);return {error:state.resendError,data:{}}},
  verifyOtp:async payload=>{calls.push(['verify',payload]);if(state.verifyError)return {error:state.verifyError};state.session=session;return {error:null,data:{user,session}}},
  signInWithPassword:async payload=>{calls.push(['signin',payload]);if(state.signinError)return {error:state.signinError};state.session=session;return {error:null,data:{user,session}}}
 };
 w.supabase={createClient:()=>({auth})};
 w.eval(source);
 const set=(id,value)=>{d.getElementById(id).value=value};
 const submit=async()=>{d.getElementById('neneAuthForm').dispatchEvent(new w.Event('submit',{cancelable:true,bubbles:true}));await tick();await tick()};
 const message=()=>d.getElementById('neneAuthMessage').textContent;
 return {w,d,state,calls,synced,set,submit,message,close:()=>dom.window.close()};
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
  t.w.neneOpenAuth('signin');t.set('neneAuthEmail',email);t.d.getElementById('neneOpenVerification').click();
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
