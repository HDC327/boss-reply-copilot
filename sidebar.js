(() => {
const $=id=>document.getElementById(id);
const C=globalThis.BossCore;
const send=m=>chrome.runtime.sendMessage(m);
const state={settings:null,activeTabId:0,status:null,models:[],modelsLoaded:false,modelsError:false,timers:{}};
const numFields=['jobTries','jobWaitSec','jobRetrySec','maxTokens','predictTimeoutSec','maxSamples','refSamples','contextMessages','maxDraftChars','followupHours','followupCount'];
const checkFields=['autoJob','followupTimeOn','followupCountOn'];
function flashSave(text='已保存',isError=false){
 const el=$('saveState');el.textContent=text;el.classList.toggle('err',!!isError);el.classList.add('show');
 clearTimeout(state.timers.flash);
 if(!isError)state.timers.flash=setTimeout(()=>el.classList.remove('show'),1400);
}
function fillModelSelect(saved){
 const sel=$('model');const names=[...state.models];sel.innerHTML='';
 if(!names.includes(saved)){const o=document.createElement('option');o.value=saved;o.textContent=saved+(state.modelsLoaded&&!state.modelsError?'（本机没找到）':'');sel.append(o);}
 for(const name of names){const o=document.createElement('option');o.value=name;o.textContent=name;sel.append(o);}
 sel.value=saved;
}
function renderModelSummary(){
 const saved=state.settings?.config?.model||C.DEFAULT_CONFIG.model;
 let tone='idle',text='检查中…',title='';
 if(state.modelsError){tone='err';text='未连接';title='本机模型没连上（LM Studio 可能没开）';}
 else if(state.modelsLoaded){if(state.models.includes(saved)){tone='ok';text='已连接';title=saved;}else{tone='warn';text='模型未找到';title='本机没找到：'+saved;}}
 const el=$('sumModel');el.title=title;el.textContent='';
 const dot=document.createElement('i');dot.className='dot '+tone;
 const span=document.createElement('span');span.textContent=text;
 el.append(dot,span);
}
function syncSummaries(){
 const parts=[];
 if($('followupTimeOn').checked)parts.push(($('followupHours').value.trim()||'24')+' 小时');
 if($('followupCountOn').checked)parts.push(($('followupCount').value.trim()||'2')+' 条');
 const followOn=parts.length>0;
 $('autoFollowup').checked=followOn;
 $('sumFollowup').textContent=followOn?parts.join(' · '):'关闭';
 $('sumLearn').textContent=$('learnOn').checked?'开启':'关闭';
 $('sumJob').textContent=$('autoJob').checked?'自动':'手动';
 $('sumFacts').textContent=$('facts').value.trim()?'已填写':'未填写';
 $('sumRange').textContent=($('contextMessages').value.trim()||'16')+' 条 · '+($('maxDraftChars').value.trim()||'240')+' 字';
 const lines=$('followupPhrases').value.split(/\r?\n/).filter(x=>x.trim()).length;
 $('phraseCount').textContent=lines?lines+' 句':'默认 '+C.DEFAULT_FOLLOWUP_PHRASES.length+' 句';
}
function fillSettings(s,opts={}){
 state.settings=s;
 const active=document.activeElement;
 if(!opts.skipActive||active!==$('facts'))$('facts').value=s.facts||'';
 $('autoPredict').checked=s.enabled!==false;
 $('learnOn').checked=s.learn!==false;
 $('sampleCount').textContent=String(s.samples?.length||0);
 const cfg=s.config||C.normalizeConfig({});
 for(const k of checkFields)$(k).checked=!!cfg[k];
 $('autoFollowup').checked=!!(cfg.followupTimeOn||cfg.followupCountOn);
 for(const k of numFields){const el=$(k);if(!el)continue;if(opts.skipActive&&active===el)continue;el.value=String(cfg[k]);}
 $('temperature').value=String(cfg.temperature);$('temperatureOut').textContent=Number(cfg.temperature).toFixed(2);
 if(!opts.skipActive||active!==$('followupPhrases'))$('followupPhrases').value=(cfg.followupPhrases||[]).join('\n');
 fillModelSelect(cfg.model);
 renderModelSummary();
 syncSummaries();
}
async function save(patch){
 try{
  const r=await send({type:'save',...patch});
  if(r?.error){$('saveState').title=String(r.error);flashSave('保存失败',true);return r;}
  if(r?.settings){state.settings=r.settings;fillSettings(r.settings,{skipActive:true});flashSave('已保存');if(state.status)renderStatus(state.status);}
  return r;
 }catch(e){$('saveState').title=String(e.message||e).slice(0,80);flashSave('保存失败',true);return null;}
}
function debounce(key,fn,ms=500){clearTimeout(state.timers[key]);state.timers[key]=setTimeout(fn,ms);}
async function refreshModels(){
 state.modelsLoaded=false;state.modelsError=false;renderModelSummary();
 try{const r=await send({type:'models'});if(r?.error)throw Error(r.error);state.models=Array.isArray(r?.models)?r.models:[];state.modelsLoaded=true;}
 catch(e){state.models=[];state.modelsError=true;}
 fillModelSelect(state.settings?.config?.model||C.DEFAULT_CONFIG.model);
 renderModelSummary();
}
async function testModel(){
 const out=$('result');out.textContent='测试中…';
 try{const r=await send({type:'predict',messages:[{role:'hr',text:'您好，请问您有AI辅助设计和视觉审核经验吗？'}],job:'测试岗位：AIGC视觉设计师'});out.textContent=r?.error||('模拟回复：'+(r.draft||'无合适候选')+(r.ms!=null?'\n耗时：'+r.ms+'ms':''));}
 catch(e){out.textContent='测试失败：'+String(e.message||e).slice(0,80);}
}
function setStatusLine(el,s){
 el.className='status-val is-'+s.tone;
 el.textContent='';
 if(s.tone==='pending'){const sp=document.createElement('span');sp.className='spin';el.append(sp);}
 else{const dot=document.createElement('i');dot.className='dot '+s.tone;el.append(dot);}
 const span=document.createElement('span');span.textContent=s.text;el.append(span);
}
function setReason(el,text){el.hidden=!text;el.textContent=text||'';}
function renderStatus(st){
 state.status=st;
 const enabled=state.settings?state.settings.enabled!==false:true;
 const view=C.statusView(st,{enabled});
 const active=!!view.active;
 $('hero').classList.toggle('hero-empty',!active);
 $('heroName').textContent=view.name;
 $('heroName').classList.toggle('is-long',view.name.length>8);
 $('heroOrg').hidden=!active||!view.sub;
 if(active&&view.sub)$('heroOrg').textContent=view.sub;
 $('heroDiv').hidden=!active;
 $('heroStatus').hidden=!active;
 $('jobUpdate').hidden=true;
 $('replyHint').hidden=true;
 $('heroCta').hidden=true;
 setReason($('jobReason'),'');
 setReason($('replyReason'),'');
 if(!active)return;
 setStatusLine($('stJob'),view.job);
 $('stJob').title=st?.jobLabel||view.job.text;
 setReason($('jobReason'),view.job.reason);
 $('jobUpdate').hidden=!view.job.update;
 if(view.job.cta){$('heroCta').hidden=false;$('heroCta').textContent=view.job.cta;}
 setStatusLine($('stReply'),view.reply);
 $('stReply').title=st?.prediction||view.reply.text;
 setReason($('replyReason'),view.reply.reason);
 $('replyHint').hidden=!view.reply.tab;
}
async function pollStatus(){
 try{
  const tabs=await chrome.tabs.query({active:true,currentWindow:true});const tab=tabs[0];
  if(!tab?.id){state.activeTabId=0;renderStatus(null);return;}
  state.activeTabId=tab.id;
  const r=await chrome.tabs.sendMessage(tab.id,{type:'getStatus'});
  renderStatus(r?.ready?r:null);
 }catch{renderStatus(null);}
}
function bind(){
 $('panel').addEventListener('input',()=>syncSummaries());
 $('autoPredict').addEventListener('change',e=>save({enabled:e.target.checked}));
 $('learnOn').addEventListener('change',e=>save({learn:e.target.checked}));
 $('autoFollowup').addEventListener('change',e=>{const v=e.target.checked;$('followupTimeOn').checked=v;$('followupCountOn').checked=v;save({config:{followupTimeOn:v,followupCountOn:v}});});
 for(const k of checkFields)$(k).addEventListener('change',e=>save({config:{[k]:e.target.checked}}));
 for(const k of numFields)$(k).addEventListener('change',e=>{const raw=e.target.value.trim();const n=Number(raw);const v=raw!==''&&Number.isFinite(n)?n:C.DEFAULT_CONFIG[k];save({config:{[k]:v}}).then(r=>{if(r?.settings)e.target.value=String(r.settings.config[k]);});});
 $('facts').addEventListener('input',()=>debounce('facts',()=>save({facts:$('facts').value}),600));
 $('file').addEventListener('change',async()=>{const f=$('file').files[0];if(!f)return;$('facts').value=(await f.text()).slice(0,14000);syncSummaries();save({facts:$('facts').value});});
 $('importBtn').addEventListener('click',()=>$('file').click());
 $('clear').addEventListener('click',async()=>{await send({type:'clear'});const s=await send({type:'settings'});if(s&&!s.error){fillSettings(s,{skipActive:true});flashSave('已清空');}});
 $('test').addEventListener('click',testModel);
 $('temperature').addEventListener('input',e=>{$('temperatureOut').textContent=Number(e.target.value).toFixed(2);debounce('temperature',()=>save({config:{temperature:Number(e.target.value)}}),250);});
 $('model').addEventListener('change',e=>save({config:{model:e.target.value}}));
 $('refreshModels').addEventListener('click',()=>refreshModels());
 $('followupPhrases').addEventListener('input',()=>debounce('phrases',()=>save({config:{followupPhrases:$('followupPhrases').value.split(/\r?\n/)}}),700));
 const runJob=()=>{if(!state.activeTabId)return;chrome.tabs.sendMessage(state.activeTabId,{type:'jobRun'}).catch(()=>{});setTimeout(pollStatus,250);};
 $('jobUpdate').addEventListener('click',runJob);
 $('heroCta').addEventListener('click',runJob);
}
async function init(){
 bind();
 try{const s=await send({type:'settings'});if(s&&!s.error)fillSettings(s);}catch(e){flashSave('读取设置失败',true);}
 pollStatus();refreshModels();
 setInterval(pollStatus,1000);
 if(chrome.storage?.onChanged)chrome.storage.onChanged.addListener((changes,area)=>{if(area==='local'&&changes.samples&&state.settings){state.settings.samples=changes.samples.newValue||[];$('sampleCount').textContent=String(state.settings.samples.length);}});
 if(chrome.tabs?.onActivated)chrome.tabs.onActivated.addListener(()=>{state.status=null;renderStatus(null);pollStatus();});
 chrome.runtime.onMessage.addListener((m,sender)=>{if(m?.type==='status'&&m.state&&sender.tab&&sender.tab.id===state.activeTabId)renderStatus(m.state);});
}
init();
})();
