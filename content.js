(() => {
if(!/\/web\/geek\/chat|\/chat/.test(location.pathname))return;
const C=globalThis.BossCore;
const rowSel='.message-item,.chat-message';
const visible=e=>!!e&&e.getClientRects().length>0&&getComputedStyle(e).visibility!=='hidden'&&getComputedStyle(e).display!=='none';
const txt=e=>(e?.innerText||e?.textContent||'').trim();
const draft=e=>e instanceof HTMLTextAreaElement||e instanceof HTMLInputElement?e.value:(e.innerText||e.textContent||'');
const getRows=root=>Array.from(root.querySelectorAll(rowSel)).filter(x=>visible(x)&&!x.querySelector(rowSel));
let enabled=true,cfg=C.normalizeConfig({});
let cached=null,heldDraft=null,requestKey='',inflight=false,currentKey='',activeId='',activeName='',activeOrg='',generation=0,pending=null,timer=0;
let currentJobKey='',jobCache='',jobNote='',jobFail='',jobFailShort='',jobState='idle',jobAuto=false,jobTries=0,jobTimer=0,jobFlags=null,predictionNote='识别会话…';
let followupSeen={},followupShownKey='',followupBusy=false,followupMutedKey='',followupTimeKey='',followupPageTime=null;
let learnedSig='',cssReady=false;
const followupOn=()=>!!(cfg.followupTimeOn||cfg.followupCountOn);
function inspect(){
 const inputs=Array.from(document.querySelectorAll('textarea,[contenteditable="true"],#chat-input')).filter(e=>visible(e)&&(e.matches('textarea,[contenteditable="true"]')));
 let found=[];
 for(const e of inputs){let root=e.parentElement;while(root&&root!==document.body){if(getRows(root).length){found.push({e,root});break;}root=root.parentElement;}}
 if(found.length!==1)return null;
 const {e,root}=found[0];const rows=getRows(root);
 const activeList=Array.from(document.querySelectorAll('li.active,li.selected,li.current,[role=listitem][aria-selected=true],.user-list .active,.chat-user-list .active,.chat-user-list .selected,.user-list .selected')).filter(x=>visible(x)&&x.querySelector('.name-text,.name-box'));
 const header=Array.from(root.querySelectorAll('.chat-header,.chat-title,.geek-chat-header,.conversation-header,.chat-info,.chat-user-info,.chat-name')).filter(visible).map(txt).filter(Boolean).map(s=>s.slice(0,180));
 const activeItem=activeList.length===1?activeList[0]:null;
 const active=activeItem?txt(activeItem.querySelector('.name-box')||activeItem.querySelector('.name-text')):'';
 let chatName='',chatOrg='';
 const nameBox=activeItem?activeItem.querySelector('.name-box'):null;
 if(nameBox){const parts=Array.from(nameBox.children).map(txt).filter(Boolean);if(parts.length>=2&&parts[0].length<=12){chatName=parts[0];chatOrg=parts.slice(1).join(' · ').slice(0,80);}}
 const id=active||header[0]||'';
 const view=globalThis.BossJobs?.findView(), meta=globalThis.BossJobs?.meta(view,id);
 const msgs=[];let lastVerified=false,lastMeRow=null,lastRole='';
 for(const row of rows){
  let c=String(row.className||'')+' '+Array.from(row.querySelectorAll('[class]')).map(x=>String(x.className||'')).join(' ');let p=row.parentElement;
  if(p&&p.matches(rowSel))c+=' '+String(p.className||'');
  const me=/(?:item-myself|message-self|msg-self|is-self|my-message|message-mine|from-me|outgoing)/i.test(c);
  const hr=/(?:item-friend|message-other|message-receive|from-other|incoming)/i.test(c);
  const a=row.querySelector('.msg-text,.message-text,.text');
  if(me===hr||!a||!visible(a))continue;
  const t=txt(a);if(t){msgs.push({role:me?'me':'hr',text:t});lastVerified=true;lastRole=me?'me':'hr';if(me)lastMeRow=row;}
 }
 const mine=msgs.filter(x=>x.role==='me').map(x=>x.text);
 const messages=C.cleanMessages(msgs,cfg.contextMessages);
 const job=Array.from(root.querySelectorAll('.chat-job,.job-info,.job-card,.job-name,.job-title,.job-salary')).filter(visible).filter(x=>!x.closest(rowSel)).map(txt).filter(Boolean).join('\n').slice(0,1000);
 return {e,root,id,name:chatName,org:chatOrg,messages,mine,job:meta?.summary||job,view,meta,verified:lastVerified,k:C.key(id+'|'+(meta?.key||job)+'|'+lastVerified,messages),lastMeRow,lastRole:lastVerified?lastRole:''};
}
const h=document.createElement('div');h.id='boss-local-copilot';document.documentElement.append(h);
const shadow=h.attachShadow({mode:'closed'});
const styleEl=document.createElement('style');shadow.append(styleEl);
const ghost=document.createElement('div');ghost.id='ghost';shadow.append(ghost);
fetch(chrome.runtime.getURL('theme.css')).then(r=>r.text()).then(css=>{styleEl.textContent=css.replace(/:root\b/g,':host');cssReady=true;if(cached){const s=inspect();if(s)position(s);}}).catch(()=>{});
function jobLabel(){
 if(jobState==='error')return jobFail;
 if(jobState==='loading'||jobState==='waiting')return jobNote||'正在补充岗位详情…';
 if(jobState==='lookup')return '正在查看岗位信息…';
 if(jobCache||jobState==='ready')return jobNote?'岗位已就绪 · '+jobNote:'岗位已就绪';
 if(currentJobKey&&!cfg.autoJob)return '岗位未抓取（自动抓岗位已关）';
 return '';
}
function buildState(){return {ready:true,chatId:activeId||'',chatName:activeName||'',chatOrg:activeOrg||'',jobKey:currentJobKey||'',jobState,jobLabel:jobLabel(),jobReason:jobState==='error'?jobFailShort:(jobState==='ready'?jobNote:''),jobHasCache:!!jobCache,jobBusy:jobState==='loading'||jobState==='waiting'||jobState==='lookup',prediction:predictionNote||'',hasDraft:!!cached,followupDraft:!!(cached&&cached.mode==='followup'),at:Date.now()};}
let lastReport='';
function report(force=false){try{const st=buildState();const sig=JSON.stringify({...st,at:0});if(!force&&sig===lastReport)return;lastReport=sig;chrome.runtime.sendMessage({type:'status',state:st}).catch(()=>{});}catch{}}
function render(){report();}
function say(s){predictionNote=s;render();}
function clear(){cached=null;ghost.style.display='none';}
function cancel(){generation++;if(inflight)chrome.runtime.sendMessage({type:'cancel'}).catch(()=>{});inflight=false;clear();}
function position(s){if(!cssReady||!cached||!C.canAccept(cached.key,s.k,draft(s.e))){ghost.style.display='none';return;}const r=s.e.getBoundingClientRect(),css=getComputedStyle(s.e),box=C.ghostLayout(r,css);ghost.textContent=cached.text;Object.assign(ghost.style,{display:'block',left:box.left+'px',top:box.top+'px',width:box.width+'px',maxHeight:box.height+'px',fontFamily:css.fontFamily,fontSize:css.fontSize,fontWeight:css.fontWeight,lineHeight:css.lineHeight,letterSpacing:css.letterSpacing,textIndent:css.textIndent,textAlign:css.textAlign,whiteSpace:css.whiteSpace==='normal'?'pre-wrap':css.whiteSpace});}
function schedule(){clearTimeout(timer);timer=setTimeout(tick,300);}
function persistSeen(){const entries=Object.entries(followupSeen).sort((a,b)=>b[1].at-a[1].at).slice(0,100);followupSeen=Object.fromEntries(entries);try{chrome.storage.local.set({followupSeen}).catch(()=>{});}catch{}}
function pageTimeFor(s){
 try{
  if(!s?.root||!s.lastMeRow)return null;
  const walker=document.createTreeWalker(s.root,NodeFilter.SHOW_TEXT);let node,best=null;
  while(node=walker.nextNode()){
   const t=String(node.nodeValue||'').trim();if(!t||t.length>24)continue;
   if(!/(\d{1,2}[:：]\d{2}|昨天|前天|星期|周[一二三四五六日天]|月.{1,3}日|\d{4}[-/.]\d{1,2})/.test(t))continue;
   const el=node.parentElement;if(!el||!visible(el)||el.closest('.msg-text,.message-text,.text'))continue;
   const ts=C.parseChatTime(t,Date.now());if(ts==null)continue;
   const pos=el.compareDocumentPosition(s.lastMeRow);
   if(el===s.lastMeRow||s.lastMeRow.contains(el)||el.contains(s.lastMeRow)||(pos&Node.DOCUMENT_POSITION_FOLLOWING))best=ts;
  }
  return best;
 }catch{return null;}
}
function tryFollowup(s){
 if(followupMutedKey===s.k){say('已发过跟进，等待HR回复');return;}
 if(followupShownKey===s.k){if(cached&&cached.key===s.k)position(s);return;}
 if(followupBusy)return;
 const key=s.k;
 const seen=followupSeen[s.id];if(!seen||seen.sig!==key){followupSeen[s.id]={sig:key,at:Date.now()};persistSeen();}
 if(followupTimeKey!==key){followupTimeKey=key;followupPageTime=pageTimeFor(s);}
 const trig=C.followupTrigger({messages:s.messages,pageTime:followupPageTime,recordedAt:followupSeen[s.id]?.at,now:Date.now(),config:cfg});
 if(!trig.hit){say('等待HR回复');return;}
 followupShownKey=key;followupBusy=true;say('正在准备跟进话…');
 chrome.runtime.sendMessage({type:'followup',messages:s.messages,job:jobCache||s.job}).then(r=>{
  followupBusy=false;if(document.hidden)return;
  const now=inspect();if(!now||!now.verified||now.id!==s.id||now.k!==key)return;
  if(r?.none){say('该跟进了，但固定话都用过了，可在侧边栏补几句');return;}
  const text=r?.draft||'';if(!text){say(r?.error||'暂无跟进草稿');return;}
  const note=r.source==='fallback'?'跟进草稿已生成（模型没连上，用固定句）· Tab 接受':'跟进草稿已生成 · Tab 接受';
  cached={key,text,mode:'followup',note};
  say(note);
  position(now);
 }).catch(()=>{followupBusy=false;say('插件连接异常，请刷新页面');});
}
function clearJob(){clearTimeout(jobTimer);jobState='idle';jobAuto=false;jobTries=0;jobFail='';jobFailShort='';jobNote='';jobFlags=null;}
function loadJob(key){
 if(currentJobKey&&currentJobKey!==key&&(jobState==='loading'||jobState==='waiting'))chrome.runtime.sendMessage({type:'jobCancel',key:currentJobKey}).catch(()=>{});
 clearTimeout(jobTimer);jobState='idle';jobAuto=false;jobTries=0;jobFail='';jobFailShort='';jobNote='';jobFlags=null;currentJobKey=key;jobCache='';
 if(!key){render();return;}
 jobState='lookup';render();
 chrome.runtime.sendMessage({type:'jobGet',key}).then(r=>{if(currentJobKey!==key)return;if(r?.text){jobCache=r.text;jobState='ready';render();cancel();requestKey='';schedule();}else{jobState='idle';render();if(cfg.autoJob)autoJob(key);}}).catch(()=>{if(currentJobKey===key){jobState='idle';render();if(cfg.autoJob)autoJob(key);}});
}
function autoJob(key){
 if(!cfg.autoJob||document.hidden||currentJobKey!==key||jobCache||jobState!=='idle')return;
 const s=inspect();if(!s||s.meta?.key!==key||!s.id||!s.view)return;
 jobAuto=true;jobTries=0;startJob(true);
}
function startJob(auto){
 const s=inspect();if(currentJobKey!==(s?.meta?.key||'')||!s?.id||!s?.view)return;
 const key=currentJobKey;clearTimeout(jobTimer);jobAuto=auto;jobTries++;jobState='loading';jobFlags=null;jobFail='';jobFailShort='';jobNote='正在补充岗位详情…';render();
 chrome.runtime.sendMessage({type:'jobBegin',meta:s.meta,autoClose:true,auto}).then(r=>{
  if(currentJobKey!==key||jobState!=='loading')return;
  const now=inspect();if(!r?.ok||now?.meta?.key!==key){failJob('nopage');return;}
  now.view.click();
  jobTimer=setTimeout(()=>{if(currentJobKey===key&&jobState==='loading'){chrome.runtime.sendMessage({type:'jobCancel',key}).catch(()=>{});failJob(jobFlags&&!jobFlags.detail?'noread':jobFlags&&!jobFlags.jd?'noread':'timeout');}},cfg.jobWaitSec*1000);
 }).catch(()=>{if(currentJobKey===key&&jobState==='loading')failJob('nopage');});
}
function failJob(reason){
 clearTimeout(jobTimer);
 if(jobAuto&&jobTries<cfg.jobTries){jobState='waiting';jobNote='没抓到（'+C.jobReasonText(reason)+'），正在重试第'+(jobTries+1)+'次…';render();const key=currentJobKey;jobTimer=setTimeout(()=>{if(currentJobKey===key&&jobState==='waiting'){jobState='idle';startJob(true);}},cfg.jobRetrySec*1000);return;}
 if(jobCache){jobState='ready';jobNote='更新没成功（'+C.jobReasonText(reason)+'）';render();return;}
 jobState='error';jobFail='岗位详情没抓到：'+C.jobErrorNote(reason,jobTries);jobFailShort=C.jobShortReason(reason,jobTries);render();
}
function runJobFromPanel(){
 const s=inspect();if(!s?.id||!s.view||!s.meta){jobState='error';jobFail='未识别职位入口，请打开职位详情';jobFailShort='没找到职位入口';render();return;}
 if(s.meta.key!==currentJobKey){clearTimeout(jobTimer);if(currentJobKey&&(jobState==='loading'||jobState==='waiting'))chrome.runtime.sendMessage({type:'jobCancel',key:currentJobKey}).catch(()=>{});currentJobKey=s.meta.key;jobCache='';}
 if(jobState==='loading'||jobState==='waiting'||jobState==='lookup')return;
 clearJob();startJob(false);
}
function learnSession(s){
 const mine=s.mine||[];if(!s.id||!mine.length)return;
 const sig=s.id+'|'+mine.length+'|'+mine.at(-1).slice(0,40);
 if(sig===learnedSig)return;learnedSig=sig;
 chrome.runtime.sendMessage({type:'learnMany',texts:mine.slice(-60)}).catch(()=>{});
}
function tick(force=false){
 if(document.hidden){if(cached)heldDraft=C.keepDraft(cached,currentKey);cancel();return;}
 const s=inspect();
 if(!s){cancel();heldDraft=null;requestKey='';say('未识别聊天输入框｜请打开单个HR对话');return;}
 if(s.id!==activeId){cancel();heldDraft=null;pending=null;activeId=s.id;requestKey='';followupShownKey='';followupMutedKey='';followupTimeKey='';followupPageTime=null;}
 activeName=s.name||'';activeOrg=s.org||'';
 if(!s.id){cancel();heldDraft=null;requestKey='';if(currentJobKey)loadJob('');say('未确认HR身份，安全暂停（不读取其他会话）');return;}
 if(s.k!==currentKey){cancel();heldDraft=null;currentKey=s.k;requestKey='';}
 if((s.meta?.key||'')!==currentJobKey)loadJob(s.meta?.key||'');
 else if(cfg.autoJob&&!jobCache&&jobState==='idle')autoJob(currentJobKey);
 if(pending&&pending.id===s.id&&s.k!==pending.key&&s.messages.at(-1)?.role==='me'){
  const sent=s.messages.at(-1).text;
  if(pending.lastDraft&&sent===pending.lastDraft&&sent!==pending.original)chrome.runtime.sendMessage({type:'learn',text:sent}).catch(()=>{});
  if(pending.followup&&sent===pending.lastDraft)followupMutedKey=s.k;
  pending=null;
 }
 learnSession(s);
 if(!s.messages.length||!s.verified){cancel();heldDraft=null;say('最新发言人未确认，暂不预测');return;}
 const last=s.messages.at(-1);
 if(draft(s.e).trim()){
  if(pending&&pending.id===s.id)pending.lastDraft=draft(s.e).trim();
  if(cached)heldDraft=C.keepDraft(cached,s.k);
  cancel();requestKey='';say('正在编辑，预测已隐藏');return;
 }
 const back=C.keepDraft(heldDraft,s.k);heldDraft=null;
 if(back){cached=back;say(cached.note||'Tab 接受');position(s);return;}
 if(!enabled||!C.shouldPredict(s.messages,'',s.verified)){
  if(cached&&cached.key===s.k&&cached.mode==='followup'){position(s);return;}
  if(!enabled&&inflight){generation++;chrome.runtime.sendMessage({type:'cancel'}).catch(()=>{});inflight=false;}
  clear();
  if(last?.role==='me'){
   if(followupOn()){tryFollowup(s);return;}
   say(enabled?'等待HR回复':'自动预测已关');return;
  }
  say(enabled?(C.closingAck(last?.text||'')?'对话已收尾':'等待HR消息'):'自动预测已关');return;
 }
 if(cached&&cached.key===s.k){position(s);return;}
 if(inflight||(!force&&requestKey===s.k))return;
 requestKey=s.k;const gen=++generation;inflight=true;say('本地模型正在预测…');
 chrome.runtime.sendMessage({type:'predict',messages:s.messages,job:jobCache||s.job,mode:'reply'}).then(r=>{
  if(gen!==generation)return;inflight=false;const now=inspect();if(!now||!now.verified||now.id!==s.id||!C.canAccept(s.k,now.k,draft(now.e))||!enabled||document.hidden)return;
  if(r.error&&!r.draft){say(r.error);return;}
  if(!r.draft){say('暂无合适回复｜可手动输入');return;}
  const note=r.source==='fallback'?'参考草稿已生成'+(r.offline?'（模型没连上，用兜底句）':'（模型没给合适内容，用兜底句）')+' · Tab 接受':'Tab 接受';
  cached={key:s.k,text:r.draft,mode:'reply',note};say(cached.note);position(now);
 }).catch(()=>{if(gen===generation){inflight=false;say('插件连接异常，请刷新页面');}});
}
function insert(e,text){e.focus();if(e instanceof HTMLTextAreaElement||e instanceof HTMLInputElement){const proto=e instanceof HTMLTextAreaElement?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;const setter=Object.getOwnPropertyDescriptor(proto,'value').set;setter.call(e,text);e.dispatchEvent(new Event('input',{bubbles:true}));}else{document.execCommand('insertText',false,text);}}
document.addEventListener('keydown',ev=>{if(ev.key!=='Tab'||ev.shiftKey||ev.ctrlKey||ev.altKey||ev.metaKey||ev.isComposing||!cached)return;const s=inspect();if(!s||!s.verified||ev.target!==s.e&&!s.e.contains(ev.target)||!C.canAccept(cached.key,s.k,draft(s.e)))return;ev.preventDefault();ev.stopImmediatePropagation();const d=cached,text=d.text,wasFollowup=d.mode==='followup';pending={id:s.id,key:s.k,original:text,lastDraft:text,followup:wasFollowup};heldDraft=C.keepDraft(d,s.k);clear();requestKey=s.k;insert(s.e,text);say(wasFollowup?'跟进草稿已填入｜请自行确认并发送':'已填入｜请自行确认并发送');},true);
document.addEventListener('input',ev=>{if(pending){const s=inspect();if(s&&s.id===pending.id&&(ev.target===s.e||s.e.contains(ev.target)))pending.lastDraft=draft(s.e).trim();}schedule();},true);
document.addEventListener('click',()=>schedule(),true);
document.addEventListener('visibilitychange',()=>{if(document.hidden){if(cached)heldDraft=C.keepDraft(cached,currentKey);cancel();}else{requestKey='';schedule();}});
window.addEventListener('resize',()=>{const s=inspect();if(s)position(s);});
window.addEventListener('scroll',()=>{const s=inspect();if(s)position(s);},true);
chrome.runtime.onMessage.addListener((m,sender,sendResponse)=>{
 if(m.type==='getStatus'){sendResponse(buildState());return false;}
 if(m.type==='jobRun'){runJobFromPanel();return false;}
 if(m.key!==currentJobKey)return false;
 if(m.type==='jobDiagnostic'&&jobState==='loading'){jobFlags=m.flags;if(m.flags?.detail)jobNote='正在读取岗位详情…';render();}
 if(m.type==='jobFailed'){if(jobState==='loading')failJob(m.reason||'mismatch');}
 if(m.type==='jobCloseFailed'){jobNote='详情页没自动关上，请手动关闭';render();}
 if(m.type==='jobDone'){clearTimeout(jobTimer);jobAuto=false;jobState='ready';jobNote='';jobFail='';jobFailShort='';render();if(!jobCache)chrome.runtime.sendMessage({type:'jobGet',key:currentJobKey}).then(r=>{if(r?.text&&jobState==='ready'){jobCache=r.text;render();if(!(cached&&cached.mode==='followup')){cancel();heldDraft=null;requestKey='';}schedule();}}).catch(()=>{});}
 return false;
});
chrome.storage.onChanged.addListener((changes,area)=>{
 if(area!=='local')return;
 if(changes.jobCache){const item=changes.jobCache.newValue?.[currentJobKey];if(item?.text){jobCache=item.text;clearTimeout(jobTimer);jobAuto=false;jobState='ready';jobFail='';jobFailShort='';if(!jobNote.startsWith('详情页'))jobNote='';render();if(!(cached&&cached.mode==='followup')){cancel();heldDraft=null;requestKey='';}schedule();}}
 if(changes.enabled){enabled=changes.enabled.newValue!==false;if(!enabled){requestKey='';if(cached&&cached.mode==='reply')clear();if(heldDraft&&heldDraft.mode==='reply')heldDraft=null;if(inflight){generation++;chrome.runtime.sendMessage({type:'cancel'}).catch(()=>{});inflight=false;}}tick();report(true);}
 if(changes.config){const prev=cfg;cfg=C.normalizeConfig(changes.config.newValue||{});if(!prev.autoJob&&cfg.autoJob&&currentJobKey&&!jobCache&&jobState==='idle')autoJob(currentJobKey);if(['followupTimeOn','followupCountOn','followupHours','followupCount','followupPhrases'].some(k=>JSON.stringify(prev[k])!==JSON.stringify(cfg[k]))){if(cached&&cached.mode==='followup')clear();if(heldDraft&&heldDraft.mode==='followup')heldDraft=null;followupShownKey='';followupTimeKey='';followupPageTime=null;}report(true);schedule();}
});
new MutationObserver(records=>{if(records.some(r=>r.target!==h))schedule();}).observe(document.body,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['class','aria-selected','contenteditable']});
setInterval(tick,1000);
Promise.all([chrome.runtime.sendMessage({type:'settings'}).catch(()=>({})),chrome.storage.local.get('followupSeen').catch(()=>({}))]).then(([s,stored])=>{
 enabled=s?.enabled!==false;cfg=C.normalizeConfig(s?.config||{});followupSeen=stored?.followupSeen||{};
 h.style.display='';tick(true);
});
})();
