const {webkit,devices}=require('playwright');
(async()=>{
 const browser=await webkit.launch();
 try {
  const page=await browser.newPage({...devices['iPhone 13'],serviceWorkers:'block'});
  page.on('pageerror',err=>console.error(err.message));
  await page.route('https://**/*',route=>route.abort());
  await page.goto('http://127.0.0.1:8765/');
  const shortcut=page.getByRole('button',{name:'Video or Picture Editing',exact:true});
  await shortcut.scrollIntoViewIfNeeded();
  const box=await shortcut.boundingBox();
  if(box.x<0||box.x+box.width>page.viewportSize().width+1)throw Error('Clipped shortcut');
  await page.evaluate(()=>{
   window.neneAuthGetAccessToken=async()=>'mock';
   window.neneAuthGetUserId=async()=>'mock';
   window.fetch=async()=>new Response(JSON.stringify({available:true}));
   return window.neneOpenPhotoDesign();
  });
  await page.getByRole('button',{name:'Review credit cost'}).waitFor();
 } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
