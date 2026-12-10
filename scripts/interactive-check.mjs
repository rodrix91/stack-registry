import { chromium } from 'playwright';
import AxeBuilder from '@axe-core/playwright';
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';
const T={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml'};
const D=process.cwd()+'/dist';
const srv=createServer((q,r)=>{let p=join(D,decodeURIComponent(new URL(q.url,'http://x').pathname));if(existsSync(p)&&statSync(p).isDirectory())p=join(p,'index.html');if(!existsSync(p)){r.writeHead(404);return r.end()}r.writeHead(200,{'content-type':T[extname(p)]||'application/octet-stream'});r.end(readFileSync(p))}).listen(0);
const B=`http://127.0.0.1:${srv.address().port}`;
const br=await chromium.launch({executablePath:'/usr/bin/google-chrome'});
let fails=0;const ok=(c,m)=>{console.log((c?'ok   ':'FAIL ')+m);if(!c)fails++};
for (const [name,vp] of [['desktop',{width:1280,height:900}],['mobile',{width:375,height:740}]]) for (const scheme of ['light','dark']) {
  const ctx=await br.newContext({viewport:vp,colorScheme:scheme,hasTouch:name==='mobile'});
  await ctx.route(/cloudflareinsights/,r=>r.abort());
  const pg=await ctx.newPage(); const errs=[]; pg.on('pageerror',e=>errs.push(e.message));
  await pg.goto(B+'/guides/');
  if(name==='desktop'){ await pg.keyboard.press('Control+k'); }
  else { await pg.locator('.topbar [data-cmdk]').click(); }
  await pg.waitForSelector('dialog#cmdk[open]',{timeout:5000}).catch(()=>{});
  ok(await pg.locator('dialog#cmdk[open]').count()===1,`${name}/${scheme} palette opens`);
  ok(await pg.evaluate(()=>document.activeElement?.id==='cmdk-q'),`${name}/${scheme} focus in input`);
  await pg.keyboard.type('playwright');
  await pg.waitForTimeout(400);
  const n=await pg.locator('#cmdk-list [role=option]').count();
  ok(n>0,`${name}/${scheme} results for "playwright": ${n}`);
  const box=await pg.locator('dialog#cmdk').boundingBox();
  ok(box && box.width<=vp.width+1 && box.x>=-1,`${name}/${scheme} dialog fits viewport (w=${box?.width})`);
  const sw=await pg.evaluate(()=>document.documentElement.scrollWidth); ok(sw<=vp.width,`${name}/${scheme} no horizontal overflow (${sw})`);
  const ax=await new AxeBuilder({page:pg}).include('#cmdk').withTags(['wcag2a','wcag2aa','wcag21aa','wcag22aa']).analyze();
  ok(ax.violations.length===0,`${name}/${scheme} axe on open palette ${ax.violations.map(v=>v.id+':'+v.nodes[0]?.target).join(' ')}`);
  await pg.keyboard.press('ArrowDown');
  const ad=await pg.locator('#cmdk-q').getAttribute('aria-activedescendant'); ok(!!ad,`${name}/${scheme} aria-activedescendant after ArrowDown (${ad})`);
  await pg.keyboard.press('Escape'); await pg.waitForTimeout(200);
  ok(await pg.locator('dialog#cmdk[open]').count()===0,`${name}/${scheme} Esc closes`);
  ok(await pg.evaluate(()=>!!document.activeElement?.closest?.('[data-cmdk]')||document.activeElement===document.body),`${name}/${scheme} focus returns (${await pg.evaluate(()=>document.activeElement?.className)})`);
  // reopen and Enter navigates
  await pg.keyboard.press(name==='desktop'?'Control+k':'/'); await pg.waitForTimeout(200);
  await pg.fill('#cmdk-q','playwright mcp'); await pg.waitForTimeout(300);
  await Promise.all([pg.waitForURL(/\/servers\//,{timeout:5000}).catch(()=>{}),pg.keyboard.press('Enter')]);
  ok(/\/servers\//.test(pg.url()),`${name}/${scheme} Enter navigates -> ${pg.url().replace(B,'')}`);
  // compare
  await pg.goto(B+'/compare/?s=playwright-mcp,browserbase-mcp'); await pg.waitForTimeout(800);
  const cols=await pg.locator('#cmp-out table thead th').count(); ok(cols>=2,`${name}/${scheme} compare table header cells ${cols}`);
  const sw2=await pg.evaluate(()=>document.documentElement.scrollWidth); ok(sw2<=vp.width,`${name}/${scheme} compare no page overflow (${sw2})`);
  const ax2=await new AxeBuilder({page:pg}).withTags(['wcag2a','wcag2aa','wcag21aa','wcag22aa']).analyze();
  ok(ax2.violations.length===0,`${name}/${scheme} axe compare rendered ${ax2.violations.map(v=>v.id).join(' ')}`);
  // keyboard: select third via keyboard
  const s3=pg.locator('form select').nth(2); await s3.focus(); await s3.selectOption({index:3}); await pg.waitForTimeout(300);
  ok(/s=.*,.*,/.test(pg.url()),`${name}/${scheme} compare 3rd select updates URL ${pg.url().replace(B,'')}`);
  ok(errs.length===0,`${name}/${scheme} no JS errors ${errs.join('|')}`);
  if(name==='mobile'&&scheme==='light'){await pg.screenshot({path:'/tmp/sr-compare-mobile.png',fullPage:false})}
  await ctx.close();
}
await br.close();srv.close();console.log('fails',fails);process.exit(fails?1:0);
