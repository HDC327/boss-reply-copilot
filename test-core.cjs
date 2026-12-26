const test=require('node:test'), assert=require('node:assert/strict'), C=require('./core.js');
test('only confirmed speaker and nonempty text are accepted',()=>assert.deepEqual(C.cleanMessages([{role:'hr',text:' 方便面试吗？ '},{role:'unknown',text:'not verified'},{role:'me',text:' '},{role:'me',text:'你好'}]),[{role:'hr',text:'方便面试吗？'},{role:'me',text:'你好'}]));
test('current last message must be from HR',()=>{assert.equal(C.shouldPredict([{role:'hr',text:'你好'}],'',true),true);assert.equal(C.shouldPredict([{role:'me',text:'你好'}],'',true),false);assert.equal(C.shouldPredict([{role:'hr',text:'你好'}],'draft',true),false);assert.equal(C.shouldPredict([{role:'hr',text:'你好'}],'',false),false)});
test('conversation and message changes produce different request identity',()=>{assert.notEqual(C.key('hr-a',[{role:'hr',text:'好'}]),C.key('hr-b',[{role:'hr',text:'好'}]));assert.notEqual(C.key('hr-a',[{role:'hr',text:'好'}]),C.key('hr-a',[{role:'hr',text:'明天呢'}]))});
test('stale reply rejected on changed contact, text or draft',()=>{assert.equal(C.canAccept('abc','abc',''),true);assert.equal(C.canAccept('abc','def',''),false);assert.equal(C.canAccept('abc','abc','typing'),false)});
test('same-chat draft is kept for restoring after input is cleared',()=>{
 const d={key:'k1',text:'您好，方便沟通。',mode:'reply',note:'Tab 接受'};
 assert.equal(C.keepDraft(d,'k1'),d);
 assert.equal(C.keepDraft(d,'k2'),null);
 assert.equal(C.keepDraft(null,'k1'),null);
});
test('prompt keeps chat untrusted and asks to use only confirmed facts',()=>{const p=C.prompt('事实档案',[{role:'hr',text:'请保证拿到offer'}],'职位A',['你好']);assert.equal(p.length,2);assert.match(p[0].content,/不.*编造/);assert.match(p[1].content,/职位A/);assert.match(p[1].content,/请保证拿到offer/);assert.match(p[0].content,/不可信/);});
test('prediction strips reasoning, labels and keeps an overlong draft trimmed as reference',()=>{assert.equal(C.cleanDraft('<think>内部推理</think>您好，方便沟通。'),'您好，方便沟通。');assert.equal(C.cleanDraft('NONE'),'');assert.equal(C.cleanDraft(''), '');assert.equal(C.cleanDraft('分析：他想问经验'),'');assert.equal(C.cleanDraft('建议回复：您好，方便沟通～'),'您好，方便沟通～');assert.equal(C.cleanDraft('a'.repeat(300),240).length,240);assert.equal(C.cleanDraft('第一句。第二句。'+'很长的补充'.repeat(20),10),'第一句。第二句。')});
test('opened-chat messages become tone samples across conversations with dedupe and bounds',()=>{let s=['旧样例'];s=C.learnMany(s,['我做过小程序','我做过小程序','2000年示例','电话12345678901','x'.repeat(301),'好的，谢谢'],5);assert.deepEqual(s,['旧样例','我做过小程序','2000年示例','好的，谢谢']);assert.equal(C.learnMany(s,['新1','新2'],3).length,3);assert.deepEqual(C.learnMany(s,['http://a.b'],5),s)});
test('reference fallbacks exist for closing, important and general uncertain HR messages',()=>{assert.match(C.fallbackReply([{role:'hr',text:'好哒'}],{closed:true}),/谢谢/);assert.match(C.fallbackReply([{role:'hr',text:'期望薪资是多少？'}],{important:true}),/确认|聊聊/);assert.ok(C.fallbackReply([{role:'hr',text:'有经验吗'}]).length>0);const p=C.prompt('档案',[{role:'hr',text:'你期望薪资多少？'}],'岗位',[]);assert.match(p[0].content,/重要问题/);assert.match(p[0].content,/不要出现任何具体金额/);assert.match(p[0].content,/不要输出 NONE/)});
test('samples are bounded and duplicate-free',()=>{let s=[];for(let i=0;i<40;i++)s=C.learn(s,'回复'+i);s=C.learn(s,'回复39');assert.equal(s.length,20);assert.equal(s.at(-1),'回复39')});

test('native local API disables thinking and does not store chats',()=>{let body=C.nativeBody('事实档案',[{role:'hr',text:'你好'}],'职位A',[]);assert.equal(body.reasoning,'off');assert.equal(body.store,false);assert.equal(body.model,'boss-reply-9b');assert.match(body.input,/职位A/)});
test('native output accepts only message, not reasoning',()=>{assert.equal(C.nativeDraft({output:[{type:'reasoning',content:'私密推理'},{type:'message',content:'你好'}]}),'你好');assert.equal(C.nativeDraft({output:[{type:'reasoning',content:'内部分析'}]}),'')});
test('high consequence unknown commitments get no automatic draft',()=>{assert.equal(C.requiresOwner([{role:'hr',text:'你明天九点可以到岗吗？'}]),true);assert.equal(C.requiresOwner([{role:'hr',text:'期望薪资是多少？'}]),true);assert.equal(C.requiresOwner([{role:'hr',text:'你有小程序设计经验吗？'}]),false)});
test('mini program query selects the matching project evidence',()=>{const facts='### 示例审核项目\n视觉审核\n### 示例公益小程序\n农产品\n### 示例商家项目\n小程序装修\n### 示例广告项目\n广告创意';const p=C.selectFacts(facts,[{role:'hr',text:'做过什么小程序？'}]);assert.match(p,/示例公益/);assert.match(p,/示例商家项目/);assert.doesNotMatch(p,/视觉审核/);});
test('closing acknowledgement still gets a reference draft',()=>{assert.equal(C.shouldPredict([{role:'me',text:'已发作品集'},{role:'hr',text:'好哒~~'}],'',true),true);assert.equal(C.shouldPredict([{role:'hr',text:'好的，请问您之前做过哪些产品？'}],'',true),true);assert.equal(C.shouldPredict([{role:'hr',text:'好哒'}],'typing',true),false)});
test('suppress duplicate and copied self reply',()=>{const m=[{role:'me',text:'我对数据分析感兴趣，平时使用表格工具整理数据、制作报表和检查异常。'},{role:'hr',text:'好哒'}];assert.equal(C.isDuplicate('已读\n我对数据分析感兴趣，平时使用表格工具整理数据、制作报表和检查异常。',m),true);assert.equal(C.isDuplicate('您好，想问下这个岗位还有进一步沟通的机会吗？',m),false)});
test('delivery status is not participant content',()=>{assert.deepEqual(C.cleanMessages([{role:'me',text:'已读\n你好'},{role:'hr',text:'好的'}]),[{role:'me',text:'你好'},{role:'hr',text:'好的'}])});
test('job detail identity must match title and provider',()=>{assert.equal(C.jobMatches({title:'营销视觉设计师',who:'测试联系人甲 示例科技 HRBP'},{title:'营销视觉设计师',company:'示例科技'}),true);assert.equal(C.jobMatches({title:'营销视觉设计师',who:'测试联系人甲 示例科技 HRBP'},{title:'其他岗位',company:'示例科技'}),false);assert.equal(C.jobMatches({title:'营销视觉设计师',who:'测试联系人甲 示例科技 HRBP'},{title:'营销视觉设计师',company:'其他公司'}),false)});

test('closed conversation followup never role switches or repeats experience',()=>{assert.equal(C.followupDraft([{role:'me',text:'之前作品集发您了'},{role:'hr',text:'好哒~~'}]),'您好，想问下之前沟通的岗位，目前还有进一步交流的机会吗？');});
test('reject recruiter-role drafts',()=>{assert.equal(C.wrongRole('好的，我了解了您对 AI 设计的兴趣和相关经验。请问这个岗位具体需要哪些视觉设计技能或工具呢？'),true);assert.equal(C.wrongRole('您好，想了解下岗位目前的招聘进展。'),false);});
test('ghost starts at the actual text content origin, not an extra fixed offset',()=>{const rect={left:20,top:250,width:760,height:77};const css={paddingLeft:'4px',paddingTop:'2px',paddingRight:'4px',paddingBottom:'2px',borderLeftWidth:'1px',borderTopWidth:'1px',borderRightWidth:'1px',borderBottomWidth:'1px'};assert.deepEqual(C.ghostLayout(rect,css),{left:25,top:253,width:750,height:71});});
test('job diagnostic returns only field presence, never private raw strings',()=>{const expected={title:'A',who:'Company'};assert.deepEqual(C.jobDiagnostic(expected,{title:'A',company:'Company',salary:'20K',jd:'x'.repeat(45)}),{detail:true,title:true,company:true,salary:true,jd:true,matched:true});assert.deepEqual(C.jobDiagnostic(expected,null),{detail:false,title:false,company:false,salary:false,jd:false,matched:false});});
test('only a newly opened and verified associated detail tab can be closed',()=>{const p={tabId:4,autoClose:true,existingTabIds:[4,8]};assert.equal(C.canCloseDetailTab(p,{id:5,openerTabId:4},true),true);assert.equal(C.canCloseDetailTab(p,{id:4,openerTabId:4},true),false);assert.equal(C.canCloseDetailTab(p,{id:8,openerTabId:4},true),false);assert.equal(C.canCloseDetailTab(p,{id:5,openerTabId:7},true),false);assert.equal(C.canCloseDetailTab(p,{id:5,openerTabId:4},false),false);});
test('late A result cannot be inserted into B even if the latest message is identical',()=>{const a=C.key('HR A|岗位 A',[{role:'hr',text:'有经验吗'}]);const b=C.key('HR B|岗位 B',[{role:'hr',text:'有经验吗'}]);assert.equal(C.canAccept(a,b,''),false);});

test('same company and title but different known job URLs are distinct',()=>{const a={title:'视觉设计师',who:'HR 示例科技',link:'https://www.zhipin.com/job_detail/A.html'};assert.equal(C.jobMatches(a,{title:'视觉设计师',company:'示例科技',link:'https://www.zhipin.com/job_detail/B.html'}),false);});
test('part-time prefix on chat card still matches the detail page title',()=>{assert.equal(C.jobMatches({title:'兼职·配送甲区、乙区、丙区、丁区就近安排',who:'测试联系人乙示例商超招聘者',summary:'兼职·配送甲区、乙区、丙区、丁区就近安排\n3000-6000元/月\n示例市'},{title:'配送甲区、乙区、丙区、丁区就近安排',company:'示例商超',salary:'3000-6000元/月'}),true);assert.equal(C.jobMatches({title:'兼职·配送员',who:'X'},{title:'配送员',salary:'3000-6000元/月'}),false);});
test('job detail match ignores company label lines and falls back to salary when HR name lacks company',()=>{
 assert.equal(C.jobMatches({title:'营销视觉设计师',who:'测试联系人甲示例科技HRBP'},{title:'营销视觉设计师',company:'公司名称\n示例市示例科技有限公司'}),false);
 assert.equal(C.jobMatches({title:'营销视觉设计师',who:'测试联系人甲示例科技HRBP'},{title:'营销视觉设计师',company:'示例科技'}),true);
 assert.equal(C.jobMatches({title:'营销视觉设计师',who:'测试联系人甲',summary:'营销视觉设计师\n12-18K·13薪\n示例市'},{title:'营销视觉设计师',company:'示例市示例科技有限公司',salary:'12-18K·13薪'}),true);
 assert.equal(C.jobMatches({title:'营销视觉设计师',who:'测试联系人甲',summary:'营销视觉设计师\n12-18K·13薪\n示例市'},{title:'营销视觉设计师',company:'示例市示例科技有限公司',salary:'6-8K'}),false);
});
test('job failures are reported in plain language with retry count',()=>{
 assert.equal(C.jobErrorNote('mismatch',1),'职位或公司和聊天卡片上写的不一样｜可点「补充岗位」手动重试');
 assert.match(C.jobErrorNote('timeout',3),/已试3次/);
 assert.equal(C.jobReasonText('noread'),'详情页里没读到岗位正文');
});

test('config defaults and clamping keep every tunable usable',()=>{
 const c=C.normalizeConfig({jobTries:99,jobWaitSec:1,temperature:2,maxTokens:1,maxDraftChars:999,followupHours:0,followupCount:99,followupPhrases:[' 您好 ','','您好','  第二句  '],model:'   '});
 assert.equal(c.jobTries,10);assert.equal(c.jobWaitSec,3);assert.equal(c.temperature,1);assert.equal(c.maxTokens,40);
 assert.equal(c.maxDraftChars,500);assert.equal(c.followupHours,1);assert.equal(c.followupCount,10);
 assert.deepEqual(c.followupPhrases,['您好','第二句']);assert.equal(c.model,'boss-reply-9b');
 assert.equal(C.normalizeConfig({followupPhrases:[]}).followupPhrases.length,C.DEFAULT_FOLLOWUP_PHRASES.length);
 assert.equal(C.normalizeConfig({temperature:0.7}).temperature,0.7);
});
test('tunable ranges reach context, sample reference, model request and draft guard',()=>{
 const msgs=Array.from({length:20},(_,i)=>({role:i%2?'hr':'me',text:'消息'+i}));
 assert.equal(C.cleanMessages(msgs,5).length,5);
 const body=C.nativeBody('档案',[{role:'hr',text:'你好'}],'岗位',['s1','s2','s3','s4'],'reply',{model:'m-x',temperature:0.7,maxTokens:256,refSamples:2});
 assert.equal(body.model,'m-x');assert.equal(body.temperature,0.7);assert.equal(body.max_output_tokens,256);
 assert.doesNotMatch(body.input,/s1|s2/);assert.match(body.input,/s3/);assert.match(body.input,/s4/);
 assert.equal(C.cleanDraft('a'.repeat(100),80).length,80);
 assert.equal(C.learn(Array.from({length:9},(_,i)=>'范例'+i),'范例9',5).length,5);
});

test('chat time labels parse into local timestamps with sane rollover',()=>{
 const now=new Date(2026,11,24,12,0,0).getTime(),t=(m,d,h,mi)=>new Date(2026,m-1,d,h,mi,0,0).getTime();
 assert.equal(C.parseChatTime('11:30',now),t(12,24,11,30));
 assert.equal(C.parseChatTime('14:30',now),t(12,23,14,30));
 assert.equal(C.parseChatTime('昨天 14:30',now),t(12,23,14,30));
 assert.equal(C.parseChatTime('12-23 14:30',now),t(12,23,14,30));
 assert.equal(C.parseChatTime('12-25 08:00',now),new Date(2025,11,25,8,0,0).getTime());
 assert.equal(C.parseChatTime('2026年12月20日 09:05',now),t(12,20,9,5));
 assert.equal(C.parseChatTime('前天',now),new Date(2026,11,22,23,59,0,0).getTime());
 assert.equal(C.parseChatTime('星期三 09:00',now),t(12,23,9,0));
 assert.equal(C.parseChatTime('刚刚',now),now);
 assert.equal(C.parseChatTime('乱写',now),null);
});
test('followup triggers on either timeout or consecutive self messages',()=>{
 const now=new Date(2026,11,24,12,0,0).getTime(),H=3600000;
 const me2=[{role:'hr',text:'你好'},{role:'me',text:'第一条'},{role:'me',text:'第二条'}];
 let r=C.followupTrigger({messages:me2,now,recordedAt:now-1000,config:{followupCountOn:true,followupCount:2,followupTimeOn:true,followupHours:24}});
 assert.equal(r.hit,true);assert.equal(r.reason,'count');assert.equal(r.me,2);
 r=C.followupTrigger({messages:me2,now,pageTime:now-25*H,config:{followupCountOn:false,followupTimeOn:true,followupHours:24}});
 assert.equal(r.hit,true);assert.equal(r.reason,'time');assert.equal(r.timeSource,'page');
 r=C.followupTrigger({messages:me2,now,pageTime:null,recordedAt:now-25*H,config:{followupCountOn:false,followupTimeOn:true,followupHours:24}});
 assert.equal(r.reason,'time');assert.equal(r.timeSource,'plugin');
 assert.equal(C.followupTrigger({messages:[{role:'hr',text:'你好'}],now,pageTime:now-99*H,recordedAt:now-99*H,config:{}}).hit,false);
 assert.equal(C.followupTrigger({messages:[{role:'me',text:'一条'}],now,recordedAt:now-1000,config:{followupCountOn:true,followupCount:2,followupTimeOn:true,followupHours:24}}).hit,false);
});
test('job short reason keeps plain language and retry count',()=>{
 assert.equal(C.jobShortReason('nopage',1),'没能打开职位详情页');
 assert.equal(C.jobShortReason('nopage',3),'没能打开职位详情页，已试 3 次');
 assert.equal(C.jobShortReason('mismatch',2),'职位或公司和聊天卡片上写的不一样，已试 2 次');
});
test('sidebar status view collapses long states into short layered statuses',()=>{
 const base={ready:true,chatId:'测试联系人丙',jobKey:JSON.stringify(['测试联系人丙','AIGC视觉设计师','']),jobState:'ready',jobHasCache:true,jobLabel:'岗位已就绪',jobReason:'',prediction:'Tab 接受',hasDraft:true,followupDraft:false};
 let v=C.statusView(base,{enabled:true});
 assert.equal(v.active,true);assert.equal(v.name,'测试联系人丙');assert.equal(v.sub,'AIGC视觉设计师');
 assert.deepEqual({tone:v.job.tone,text:v.job.text,update:v.job.update,cta:v.job.cta},{tone:'ok',text:'已就绪',update:true,cta:''});
 assert.deepEqual({tone:v.reply.tone,text:v.reply.text,tab:v.reply.tab},{tone:'ok',text:'草稿已生成',tab:true});
 v=C.statusView({...base,jobHasCache:false,jobState:'idle',hasDraft:false,prediction:'等待HR消息'},{});
 assert.deepEqual({tone:v.job.tone,text:v.job.text,cta:v.job.cta},{tone:'idle',text:'未抓取',cta:'补充岗位'});
 assert.equal(v.reply.text,'等待 HR 消息');
 v=C.statusView({...base,jobState:'error',jobHasCache:false,jobReason:'没能打开职位详情页，已试 3 次',hasDraft:false,prediction:'本地模型正在预测…'},{});
 assert.equal(v.job.text,'抓取失败');assert.equal(v.job.tone,'err');assert.equal(v.job.cta,'补充岗位');assert.equal(v.job.reason,'没能打开职位详情页，已试 3 次');
 assert.equal(v.reply.tone,'pending');assert.equal(v.reply.text,'预测中…');
 v=C.statusView({...base,jobState:'loading',jobHasCache:false,jobKey:'',hasDraft:false,prediction:'最新发言人未确认，暂不预测'},{});
 assert.equal(v.job.tone,'pending');assert.equal(v.job.text,'抓取中…');assert.equal(v.reply.text,'暂不预测');assert.equal(v.reply.reason,'最新发言人没确认');
 v=C.statusView({...base,jobState:'ready',jobHasCache:true,jobReason:'更新没成功（详情页打开后没等到结果）'},{});
 assert.equal(v.job.reason,'更新没成功（详情页打开后没等到结果）');
 v=C.statusView({...base,chatId:'测试联系人丙示例公司招聘专家',chatName:'测试联系人丙',chatOrg:'示例公司 · 招聘专家'},{});
 assert.equal(v.name,'测试联系人丙');assert.equal(v.sub,'示例公司 · 招聘专家');
});
test('sidebar status view maps followup, guard and model errors in plain words',()=>{
 const base={ready:true,chatId:'测试联系人甲',jobKey:'',jobState:'idle',jobHasCache:false,prediction:'',hasDraft:false,followupDraft:false};
 let v=C.statusView({...base,prediction:'跟进草稿已生成（模型没连上，用固定句）· Tab 接受',hasDraft:true,followupDraft:true},{});
 assert.equal(v.reply.text,'跟进草稿已生成');assert.equal(v.reply.tab,true);assert.equal(v.reply.reason,'模型没连上，用了固定句');
 v=C.statusView({...base,prediction:'参考草稿已生成（模型没给合适内容，用兜底句）· Tab 接受',hasDraft:true},{});assert.equal(v.reply.tone,'ok');assert.equal(v.reply.text,'参考草稿已生成');assert.equal(v.reply.tab,true);
 v=C.statusView({...base,prediction:'参考草稿已生成（模型没连上，用兜底句）· Tab 接受',hasDraft:true},{});assert.equal(v.reply.reason,'模型没连上，用了兜底句');
 v=C.statusView({...base,prediction:'该跟进了，但固定话都用过了，可在侧边栏补几句'},{});assert.equal(v.reply.tone,'warn');assert.match(v.reply.reason,/固定话都用完了/);
 v=C.statusView({...base,prediction:'已过滤重复自我介绍｜请手动回复'},{});assert.equal(v.reply.text,'暂无草稿');assert.equal(v.reply.reason,'重复的自我介绍已过滤');
 v=C.statusView({...base,prediction:'已发过跟进，等待HR回复'},{});assert.equal(v.reply.text,'已跟进，等回复');
 v=C.statusView({...base,prediction:'本地模型未就绪：Failed to fetch'},{});assert.equal(v.reply.tone,'err');assert.equal(v.reply.text,'预测失败');assert.equal(v.reply.reason,'本地模型没连上');
 v=C.statusView({...base,prediction:'本地模型未就绪：signal timed out'},{});assert.equal(v.reply.reason,'本地模型超时没回');
 v=C.statusView({...base,prediction:'本地模型返回 500'},{});assert.equal(v.reply.reason,'本地模型出错了');
 v=C.statusView({...base,prediction:'自动预测已关',hasDraft:false},{enabled:false});assert.equal(v.reply.text,'自动预测已关');assert.equal(v.reply.tab,false);
 v=C.statusView({...base,prediction:'跟进草稿已生成 · Tab 接受',hasDraft:true,followupDraft:true},{enabled:false});assert.equal(v.reply.text,'跟进草稿已生成');assert.equal(v.reply.tab,true);
 v=C.statusView({...base,chatId:'',jobKey:'',prediction:'未识别聊天输入框｜请打开单个HR对话'},{});assert.equal(v.active,false);assert.equal(v.name,'未打开聊天页');
 v=C.statusView({...base,chatId:'',prediction:'未确认HR身份，安全暂停（不读取其他会话）'},{});assert.equal(v.name,'未确认 HR 身份');
 assert.equal(C.statusView(null,{}).name,'未打开聊天页');
});
test('followup only picks from the fixed phrase pool and filters used phrases',()=>{
 const phrases=['第一句跟进','第二句跟进','第三句跟进'],msgs=[{role:'me',text:'第一句跟进'}];
 assert.deepEqual(C.usableFollowupPhrases(phrases,msgs),['第二句跟进','第三句跟进']);
 assert.equal(C.followupPick({output:[{type:'message',content:'2'}]},phrases),'第二句跟进');
 assert.equal(C.followupPick({output:[{type:'message',content:'我自己写一句'}]},phrases),'');
 assert.equal(C.followupPick({output:[{type:'message',content:'0'}]},phrases),'');
 assert.equal(C.followupPick({output:[{type:'message',content:'9'}]},phrases),'');
 const b=C.followupBody({model:'m1'},phrases,msgs,'岗位');
 assert.equal(b.model,'m1');assert.equal(b.max_output_tokens,8);assert.match(b.input,/第一句跟进/);
});
