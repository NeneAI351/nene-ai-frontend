const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),crypto=require('node:crypto');
const pages=['index.html','credits.html','delete-account.html','privacy-help.html','privacy.html','terms.html','advertisement-help.html','creation-help.html','website/index.html'];
for(const file of pages)test(file+' has compatible CSP before active resources',()=>{
 const html=fs.readFileSync(file,'utf8');
 const meta=html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)">/);
 assert.ok(meta);
 const first=html.search(/<(script|link|style)\b/i);
 assert.ok(first===-1||meta.index<first);
 assert.match(meta[1],/object-src 'none'/);
 assert.match(meta[1],/base-uri 'self'/);
 assert.match(meta[1],/script-src-elem 'self' blob:/);
 for(const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)){
  if(!/src=/i.test(m[1])&&m[2].trim())assert.ok(meta[1].includes("'sha256-"+crypto.createHash('sha256').update(m[2]).digest('base64')+"'"));
 }
 assert.ok(!html.includes('https://cdn.jsdelivr.net/npm/@supabase/supabase-js'));
});
test('diagnostic and backup HTML excluded without excluding customer credit or privacy pages',()=>{
 const config=fs.readFileSync('_config.yml','utf8');
 assert.match(config,/exclude:/);
 for(const file of [...fs.readdirSync('.').filter(f=>f.startsWith('index')&&f!=='index.html'),'production-account-check.html','payment-test.html','payment-live-check.html']){
  assert.ok(config.includes('"'+file+'"'),file);
 }
 for(const file of ['index.html','credits.html','delete-account.html','privacy-help.html'])assert.ok(!config.includes('"'+file+'"'),file);
});
