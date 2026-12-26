
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),C=require('./core.js');
function fixture(opts={}){
 const local=Object.assign({},opts.local||{}),session={},sent=[],closed=[],updated=[]; let cb;
 const storage=o=>({get:async k=>Object.fromEntries((Array.isArray(k)?k:[k]).filter(x=>x in o).map(x=>[x,o[x]])),set:async data=>Object.assign(o,data),remove:async k=>delete o[k]});
 const context=vm.createContext({fetch:opts.fetch||(async()=>{throw Error('offline')}),AbortController,AbortSignal,performance,setTimeout,clearTimeout,chrome:{storage:{local:storage(local),session:storage(session)},tabs:{query:async()=>[{id:4},{id:8}],sendMessage:async(id,msg)=>{sent.push({id,msg})},remove:async id=>{closed.push(id)},get:async id=>({id,active:true}),update:async(id,opt)=>{updated.push({id,opt})}},runtime:{onMessage:{addListener:f=>{cb=f}},getURL:p=>p}},importScripts:n=>vm.runInContext(fs.readFileSync(n,'utf8'),context)});
 vm.runInContext(fs.readFileSync('background.js','utf8'),context);
 return {local,session,sent,closed,updated,send:(m,sender)=>new Promise(resolve=>cb(m,sender,resolve))};
}
const src={tab:{id:4},url:'https://www.zhipin.com/web/geek/chat'};
const detail={title:'视觉设计师',company:'测试公司',salary:'20K',jd:'测试岗位职责内容'.repeat(8),link:'https://www.zhipin.com/job_detail/A.html'};
const meta={title:detail.title,who:'李女士 测试公司',key:'test-A',link:detail.link};
test('one click saves only matching JD, reports successful fields, then closes new child tab',async()=>{const f=fixture();assert.equal((await f.send({type:'jobBegin',meta,autoClose:true},src)).ok,true);const other={tab:{id:6,openerTabId:7},url:detail.link};assert.equal((await f.send({type:'jobCapture',detail},other)).ok,false);const page={tab:{id:5,openerTabId:4},url:detail.link};assert.equal((await f.send({type:'jobCapture',detail},page)).ok,true);assert.match(f.local.jobCache['test-A'].text,/测试岗位职责内容/);assert.deepEqual(f.closed,[5]);assert.equal(f.sent[0].msg.type,'jobDone');assert.equal(f.sent[0].msg.flags.jd,true);assert.equal(f.session.jobPending,undefined);});
test('wrong JD never saves or closes; pre-existing detail tab never auto closes',async()=>{const f=fixture();await f.send({type:'jobBegin',meta,autoClose:true},src);const tab={tab:{id:8,openerTabId:4},url:detail.link};assert.equal((await f.send({type:'jobCapture',detail:{...detail,link:'https://www.zhipin.com/job_detail/B.html'}},tab)).ok,false);assert.equal(f.local.jobCache,undefined);assert.equal((await f.send({type:'jobCapture',detail},tab)).ok,true);assert.deepEqual(f.closed,[]);});
test('page injects only the draft ghost, no in-page status bar or buttons',()=>{const s=fs.readFileSync('content.js','utf8');assert.doesNotMatch(s,/<button\b/);assert.doesNotMatch(s,/#bar|id="status"|id="job"/);assert.match(s,/ghost\.id='ghost'/);});
test('clearing the input restores the same draft, including after Tab accept',()=>{const s=fs.readFileSync('content.js','utf8');assert.match(s,/if\(cached\)heldDraft=C\.keepDraft\(cached,s\.k\)/);assert.match(s,/const back=C\.keepDraft\(heldDraft,s\.k\);heldDraft=null;/);assert.match(s,/heldDraft=C\.keepDraft\(d,s\.k\);clear\(\)/);assert.match(s,/cached=\{key:s\.k,text:r\.draft,mode:'reply',note\}/);assert.match(s,/{key,text,mode:'followup',note}/);});
test('auto predict and auto followup are independent and retry background job',()=>{const s=fs.readFileSync('content.js','utf8');assert.match(s,/const followupOn=\(\)=>!!\(cfg\.followupTimeOn\|\|cfg\.followupCountOn\)/);assert.match(s,/if\(!enabled\)\{requestKey='';\s*if\(cached&&cached\.mode==='reply'\)clear\(\)/);assert.match(s,/if\(last\?\.role==='me'\)\{\s*if\(followupOn\(\)\)\{tryFollowup\(s\);return;\}/);assert.match(s,/else if\(cfg\.autoJob&&!jobCache&&jobState==='idle'\)autoJob\(currentJobKey\)/);assert.match(s,/type:'learnMany'/);assert.match(s,/function learnSession/);});
test('manifest uses side panel instead of popup',()=>{const m=JSON.parse(fs.readFileSync('manifest.json','utf8'));assert.equal(m.side_panel.default_path,'sidebar.html');assert.equal(m.action.default_popup,undefined);assert.ok(m.permissions.includes('sidePanel'));assert.ok(m.web_accessible_resources.some(r=>r.resources.includes('theme.css')));});
test('detail tab opened for a pending job returns focus to chat and closes on mismatch',async()=>{const f=fixture();await f.send({type:'jobBegin',meta,autoClose:true},src);const page={tab:{id:5,openerTabId:4,active:true},url:detail.link};const r=await f.send({type:'jobPending'},page);assert.equal(r.pending.meta.key,'test-A');assert.equal(f.session.jobPending.detailTabId,5);assert.ok(f.updated.some(u=>u.id===4&&u.opt.active===true));assert.equal((await f.send({type:'jobFailed',key:meta.key,reason:'mismatch'},page)).ok,true);assert.equal(f.session.jobPending,undefined);assert.deepEqual(f.closed,[5]);assert.equal(f.sent.at(-1).msg.type,'jobFailed');assert.equal(f.sent.at(-1).msg.reason,'mismatch');});
test('timeout cancel removes pending and closes only the detail tab opened for it',async()=>{const f=fixture();await f.send({type:'jobBegin',meta,autoClose:true},src);const page={tab:{id:5,openerTabId:4},url:detail.link};await f.send({type:'jobPending'},page);assert.equal((await f.send({type:'jobCancel',key:meta.key},src)).ok,true);assert.equal(f.session.jobPending,undefined);assert.deepEqual(f.closed,[5]);});
test('a later pending job does not reuse the previous detail tab identity',async()=>{const f=fixture();await f.send({type:'jobBegin',meta,autoClose:true},src);const page={tab:{id:5,openerTabId:4},url:detail.link};await f.send({type:'jobPending'},page);assert.equal((await f.send({type:'jobCancel',key:'other'},src)).ok,false);assert.equal(f.session.jobPending.detailTabId,5);});

test('settings return defaults and partial config saves merge with clamping',async()=>{
 const f=fixture({local:{facts:'档案'}});
 let r=await f.send({type:'settings'},{});
 assert.equal(r.config.jobTries,3);assert.equal(r.config.model,'boss-reply-9b');assert.equal(r.config.followupPhrases.length,C.DEFAULT_FOLLOWUP_PHRASES.length);
 r=await f.send({type:'save',config:{jobTries:99,temperature:-1,model:'m1',followupPhrases:[' 甲 ','乙']}},{});
 assert.equal(r.ok,true);assert.equal(r.settings.config.jobTries,10);assert.equal(r.settings.config.temperature,0);assert.equal(r.settings.config.model,'m1');assert.equal(JSON.stringify(r.settings.config.followupPhrases),JSON.stringify(['甲','乙']));
 r=await f.send({type:'save',config:{maxTokens:200}},{});
 assert.equal(r.settings.config.maxTokens,200);assert.equal(r.settings.config.model,'m1');assert.equal(JSON.stringify(r.settings.config.followupPhrases),JSON.stringify(['甲','乙']));
});
test('web pages cannot change settings',async()=>{
 const f=fixture({local:{facts:'原档案'}});
 const r=await f.send({type:'save',facts:'篡改'},{tab:{id:4},url:'https://www.zhipin.com/web/geek/chat'});
 assert.equal(r.error,'settings only');assert.equal(f.local.facts,'原档案');
});
test('predict request uses configured model, temperature and token limit',async()=>{
 let body=null;
 const fetchMock=async(url,opt)=>{body=JSON.parse(opt.body);return {ok:true,json:async()=>({output:[{type:'message',content:'您好，方便沟通。'}]})};};
 const f=fixture({local:{facts:'档案',enabled:true,config:{model:'local-x',temperature:0.5,maxTokens:200}},fetch:fetchMock});
 const r=await f.send({type:'predict',messages:[{role:'hr',text:'请问您有相关经验吗？'}],job:'岗位A'},{tab:{id:4}});
 assert.equal(r.draft,'您好，方便沟通。');assert.equal(body.model,'local-x');assert.equal(body.temperature,0.5);assert.equal(body.max_output_tokens,200);
});
test('sidebar keeps every setting and drops explanatory copy',()=>{
 const h=fs.readFileSync('sidebar.html','utf8');
 for(const id of ['autoPredict','autoFollowup','facts','followupTimeOn','followupCountOn','followupPhrases','model','temperature','maxTokens','predictTimeoutSec','contextMessages','maxDraftChars','learnOn','maxSamples','refSamples','autoJob','jobTries','jobWaitSec','jobRetrySec','heroName','stJob','stReply','jobUpdate','jobReason','replyReason','heroCta'])assert.match(h,new RegExp('id="'+id+'"'));
 for(const t of ['class="hint"','只预测，不发送','修改自动保存','只在本机处理','可在侧边栏'])assert.equal(h.includes(t),false);
});
test('predict always tries to give a reference draft, even when the model is empty, wrong-role or offline',async()=>{
 const one=text=>async()=>({ok:true,json:async()=>({output:[{type:'message',content:text}]})});
 let f=fixture({local:{facts:'档案'},fetch:one('NONE')});
 let r=await f.send({type:'predict',messages:[{role:'hr',text:'请问您有相关经验吗？'}],job:'岗位'},{tab:{id:4}});
 assert.equal(r.source,'fallback');assert.equal(r.why,'empty');assert.ok(r.draft.length>0);
 f=fixture({local:{facts:'档案'},fetch:one('我了解了您对AI设计的兴趣和相关经验，请问岗位要求？')});
 r=await f.send({type:'predict',messages:[{role:'hr',text:'请问您有相关经验吗？'}],job:'岗位'},{tab:{id:4}});
 assert.equal(r.source,'fallback');assert.equal(r.why,'role');assert.notEqual(r.draft,'我了解了您对AI设计的兴趣和相关经验，请问岗位要求？');assert.ok(r.draft.length>0);
 f=fixture({local:{facts:'档案'},fetch:one('您好，我做过相关设计。')});
 r=await f.send({type:'predict',messages:[{role:'me',text:'您好，我做过相关设计。'},{role:'hr',text:'请问您有相关经验吗？'}],job:'岗位'},{tab:{id:4}});
 assert.equal(r.source,'fallback');assert.equal(r.why,'duplicate');assert.ok(r.draft.length>0);
 f=fixture({local:{facts:'档案'}});
 r=await f.send({type:'predict',messages:[{role:'hr',text:'请问您有相关经验吗？'}],job:'岗位'},{tab:{id:4}});
 assert.equal(r.source,'fallback');assert.equal(r.offline,true);assert.ok(r.draft.length>0);assert.match(r.error,/未就绪/);
});
test('important and closing questions also get reference drafts instead of being blocked',async()=>{
 let body=null;const fetchMock=async(url,opt)=>{body=JSON.parse(opt.body);return {ok:true,json:async()=>({output:[{type:'message',content:'这块我想先了解下岗位的薪资范围，也方便结合我的期望聊聊～'}]})};};
 let f=fixture({local:{facts:'档案'},fetch:fetchMock});
 let r=await f.send({type:'predict',messages:[{role:'hr',text:'你期望薪资是多少？'}],job:'岗位'},{tab:{id:4}});
 assert.equal(r.source,'model');assert.equal(r.draft,'这块我想先了解下岗位的薪资范围，也方便结合我的期望聊聊～');assert.match(body.system_prompt,/重要问题/);
 f=fixture({local:{facts:'档案'},fetch:async()=>({ok:true,json:async()=>({output:[{type:'message',content:'好的，谢谢您～'}]})})});
 r=await f.send({type:'predict',messages:[{role:'me',text:'已发作品集'},{role:'hr',text:'好哒~~'}],job:''},{tab:{id:4}});
 assert.equal(r.source,'model');assert.equal(r.draft,'好的，谢谢您～');
});
test('opened conversations feed tone samples in batches across chats',async()=>{
 const f=fixture({local:{facts:'档案',config:{maxSamples:3}}});
 await f.send({type:'learnMany',texts:['第一条','第二条','第三条','第四条']},{});
 assert.equal(JSON.stringify(f.local.samples),JSON.stringify(['第二条','第三条','第四条']));
 await f.send({type:'learnMany',texts:['第三条','第五条']},{});
 assert.equal(JSON.stringify(f.local.samples),JSON.stringify(['第三条','第四条','第五条']));
 const off=fixture({local:{facts:'档案',learn:false,samples:['原']}});
 await off.send({type:'learnMany',texts:['新']},{});
 assert.equal(JSON.stringify(off.local.samples),JSON.stringify(['原']));
});
test('job card with yuan salary format is recognised for HR sessions like 测试联系人乙',()=>{
 const ctx=vm.createContext({BossCore:C,document:{addEventListener(){},querySelectorAll:()=>[]},location:{pathname:'/'},setInterval:()=>0,clearInterval(){},getComputedStyle:()=>({}),chrome:{},NodeFilter:{}});
 ctx.globalThis=ctx;vm.runInContext(fs.readFileSync('job.js','utf8'),ctx);
 const top={innerText:'兼职·配送甲区、乙区、丙区、丁区就近安排\n3000-6000元/月\n示例市\n查看职位 ',parentElement:null,querySelector:()=>null,querySelectorAll:()=>[]};
 const mid={innerText:'查看职位 ',parentElement:top,querySelector:()=>null,querySelectorAll:()=>[]};
 const view={parentElement:mid,closest:()=>null};
 const m=ctx.BossJobs.meta(view,'测试联系人乙示例商超招聘者');
 assert.ok(m);assert.equal(m.title,'兼职·配送甲区、乙区、丙区、丁区就近安排');assert.match(m.summary,/3000-6000元\/月/);
});
test('followup picks only one fixed phrase, never model-written text, and falls back offline',async()=>{
 const phrases=['第一句跟进','第二句跟进','第三句跟进'];
 const reply=text=>async()=>({ok:true,json:async()=>({output:[{type:'message',content:text}]})});
 let f=fixture({local:{facts:'档案',config:{followupPhrases:phrases}},fetch:reply('2')});
 let r=await f.send({type:'followup',messages:[{role:'me',text:'您好'}],job:''},{});
 assert.equal(r.draft,'第二句跟进');assert.equal(r.source,'model');
 f=fixture({local:{facts:'档案',config:{followupPhrases:phrases}},fetch:reply('我自己再写一句')});
 r=await f.send({type:'followup',messages:[{role:'me',text:'您好'}],job:''},{});
 assert.equal(r.draft,'第一句跟进');assert.equal(r.source,'fallback');
 f=fixture({local:{facts:'档案',config:{followupPhrases:phrases}}});
 r=await f.send({type:'followup',messages:[{role:'me',text:'您好'}],job:''},{});
 assert.equal(r.draft,'第一句跟进');assert.equal(r.source,'fallback');
 f=fixture({local:{facts:'档案',config:{followupPhrases:phrases}},fetch:reply('1')});
 r=await f.send({type:'followup',messages:[{role:'me',text:'第一句跟进'}],job:''},{});
 assert.equal(r.draft,'第二句跟进');
});