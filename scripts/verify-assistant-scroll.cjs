// UI regression with a long local response fixture; no model service required.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const fs=require('node:fs');const assert=require('node:assert/strict');
const base=process.env.ENTRY_BASE_URL || 'http://localhost:3003';
(async()=>{
const browser=await chromium.launch({...(process.env.PLAYWRIGHT_EXECUTABLE?{executablePath:process.env.PLAYWRIGHT_EXECUTABLE}:{}),headless:true});
const results={checks:[],errors:[]};const check=(name,value)=>{assert.ok(value,name);results.checks.push(name);};
try {fs.mkdirSync('tmp',{recursive:true});
for(const mobile of [false,true]){
 const label=mobile?'mobile':'desktop';const p=await browser.newPage({viewport:mobile?{width:375,height:667}:{width:1280,height:800},isMobile:mobile,hasTouch:mobile});
 p.on('pageerror',e=>results.errors.push(e.message));
 await p.route('**/api/portfolio-assistant',r=>r.fulfill({json:{mode:'local',answer:Array.from({length:80},(_,i)=>`第 ${i+1} 段：这是用于验证长回答完整滚动的测试内容。`).join('\n\n')+'\n\nEND OF ANSWER',sources:[]}}));
 await p.goto(base+'/work',{waitUntil:'networkidle'});await p.locator('.assistant-pet-button').click();await p.locator('.assistant-panel').waitFor({state:'visible'});await p.waitForTimeout(400);
 check(label+' removes storage note',!(await p.locator('.assistant-panel').innerText()).includes('对话仅保存在当前浏览器标签页'));
 if(!mobile)check('desktop tests with Lenis active',await p.evaluate(()=>!!window.__lenis));
 await p.locator('#portfolio-question').fill('测试长回答');await p.getByRole('button',{name:'发送',exact:true}).click();await p.locator('.assistant-answer').waitFor({state:'visible'});await p.waitForTimeout(200);
 const body=p.locator('.assistant-panel-body');check(label+' answer overflows',await body.evaluate(n=>n.scrollHeight>n.clientHeight));
 const windowBefore=await p.evaluate(()=>window.scrollY);await body.evaluate(n=>{n.scrollTop=0;});await p.waitForTimeout(150);
 const rect=await body.boundingBox();if(mobile){const c=await p.context().newCDPSession(p);const start=rect.y+rect.height-25;await c.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:rect.x+70,y:start}]});for(let i=1;i<=5;i++){await c.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:rect.x+70,y:start-i*25}]});await p.waitForTimeout(40);}await c.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});}else{await p.mouse.move(rect.x+80,rect.y+80);await p.mouse.wheel(0,600);}
 await p.waitForTimeout(450);check(label+' scroll gesture moves answer',await body.evaluate(n=>n.scrollTop>0));check(label+' gesture leaves website in place',Math.abs((await p.evaluate(()=>window.scrollY))-windowBefore)<1);
 await body.evaluate(n=>{n.scrollTop=n.scrollHeight;});await p.waitForTimeout(200);
 check(label+' end of answer reachable',await p.evaluate(()=>{const n=document.querySelector('.assistant-answer > div'),text=n.firstChild,r=document.createRange(),at=text.textContent.indexOf('END OF ANSWER');r.setStart(text,at);r.setEnd(text,at+13);const end=r.getBoundingClientRect(),body=document.querySelector('.assistant-panel-body').getBoundingClientRect();return end.top>=body.top-1&&end.bottom<=body.bottom+1;}));
 check(label+' input stays visible',await p.locator('#portfolio-question').evaluate(n=>{const r=n.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight;}));
 await p.screenshot({path:'tmp/assistant-scroll-'+label+'.png'});await p.getByRole('button',{name:'清空对话',exact:true}).click();check(label+' clear restores welcome',await p.locator('.assistant-welcome').isVisible());await p.close();
}
check('no browser errors',results.errors.length===0);fs.writeFileSync('tmp/assistant-scroll-verification.json',JSON.stringify(results,null,2));console.log(JSON.stringify(results,null,2));
}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
