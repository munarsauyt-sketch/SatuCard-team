import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {existsSync} from 'node:fs';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {tmpdir} from 'node:os';

const root=fileURLToPath(new URL('..',import.meta.url));
const out=resolve(process.env.HERO_PERF_OUTPUT || resolve(tmpdir(),'satucard-hero-performance'));
const origin='http://127.0.0.1:8794';
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.jpg':'image/jpeg','.png':'image/png','.svg':'image/svg+xml','.woff2':'font/woff2'};
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'msedge'});
const report={samples:[],checks:[]};
await mkdir(out,{recursive:true});
try {
 const ctx=await browser.newContext({viewport:{width:1440,height:900},deviceScaleFactor:2});
 await ctx.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(url.origin!==origin)return route.abort();
  if(url.pathname.startsWith('/api/'))return route.fulfill({json:{available:false,projects:[]}});
  const file=resolve(root,'.'+url.pathname);
  if(!file.startsWith(resolve(root)+sep)||!existsSync(file))return route.fulfill({status:404,body:''});
  return route.fulfill({path:file,contentType:mime[extname(file)]});
 });
 const page=await ctx.newPage(),errors=[],requests=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.on('request',r=>requests.push(r.url()));
 await page.goto(origin+'/index.html');
 await page.waitForSelector('.print-field canvas');
 const active=n=>page.waitForFunction(count=>document.getAnimations().filter(a=>a.animationName==='card-drift'&&a.playState==='running').length===count,n);
 const floating=expected=>page.waitForFunction(value=>document.getAnimations().some(a=>a.animationName==='print-float'&&a.playState==='running')===value,expected);
 await active(6);
 await floating(false);
 await page.locator('.landing-bento').scrollIntoViewIfNeeded();
 await active(0);
 await floating(true);
 assert.equal(await page.locator('.print-field canvas').count(),9);
 assert.deepEqual(await page.locator('.print-field').evaluate(el=>{
   const style=getComputedStyle(el);
   return [style.position,style.zIndex,style.pointerEvents,el.getAttribute('aria-hidden')];
 }),['absolute','-1','none','true']);
 await page.emulateMedia({reducedMotion:'reduce'});
 await floating(false);
 await page.emulateMedia({reducedMotion:'no-preference'});
 await floating(true);
 await page.evaluate(()=>scrollTo({top:0,behavior:'instant'}));
 await active(6);
 await floating(false);
 await page.emulateMedia({reducedMotion:'reduce'});
 await active(0);
 assert.deepEqual(requests.filter(url=>/hero-3d|three\.bundle/.test(url)),[]);
 assert.deepEqual(errors,[]);
 report.checks.push('No WebGL downloads, drift suspended offscreen and under reduced motion, nine passive background prints');
 await writeFile(resolve(out,'report.json'),JSON.stringify(report));
 console.log(report.checks);
} finally { await browser.close(); }

