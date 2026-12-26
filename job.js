(() => {
const C=globalThis.BossCore;
const visible=e=>!!e&&e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden'&&getComputedStyle(e).display!=='none';
const shown=e=>!!e&&getComputedStyle(e).visibility!=='hidden'&&getComputedStyle(e).display!=='none';
const text=e=>(e?.innerText||e?.textContent||'').trim();
const salary=/(?:\d+(?:\.\d+)?\s*(?:[-–~～]\s*\d+(?:\.\d+)?\s*)?[kK](?:\s*[·•]\s*\d+薪)?|\d+(?:\.\d+)?\s*(?:[-–~～]\s*\d+(?:\.\d+)?\s*)?元\s*(?:\/\s*)?(?:月|天|小时|时|年)?)/;
const DESC='.job-sec-text,.job-detail-section .job-desc,.job-detail-section .text,.job-description,.job-desc,.job-detail .job-sec .text';
const skip=e=>!!e.closest('.job-detail-company,.company-info-box,.prop-item,.security-box,.message-item,.chat-message');
const cleanCompany=s=>{const lines=String(s||'').split(/\n/).map(x=>x.trim()).filter(Boolean);const last=(lines.at(-1)||'').replace(/^公司名称[:：]?\s*/,'');return last.length<=40?last:'';};
function findView(){const xs=[...document.querySelectorAll('a,button,span,div')].filter(e=>visible(e)&&/^查看职位[›>》\s]*$/.test(text(e))&&!Array.from(e.children).some(c=>visible(c)&&/^查看职位[›>》\s]*$/.test(text(c))));return xs.length===1?xs[0]:null;}
function meta(view,who){
 if(!view||!who)return null;let p=view.parentElement;for(let i=0;i<6&&p&&p!==document.body;i++,p=p.parentElement){const s=text(p);if(s.length>230||p.querySelector('.message-item,.chat-message'))break;const m=s.match(salary);if(!m)continue;const before=s.slice(0,m.index).trim().split(/\n/).filter(Boolean);let title=before.at(-1)?.trim();if(!title||title.length>80)continue;const a=view.closest('a[href]');let link='';if(a){try{const u=new URL(a.href);if(u.origin===location.origin&&/\/job_detail\//.test(u.pathname))link=u.origin+u.pathname;}catch{}}const summary=s.replace(/查看职位[›>》\s]*$/,'').trim();return {title,who,link,summary,key:JSON.stringify([who,title,link]).slice(0,400)};}return null;
}
const first=(root,sel)=>Array.from(root.querySelectorAll(sel)).filter(visible).map(text).find(t=>t.length>0&&t.length<160)||'';
const normTitle=t=>String(t||'').toLowerCase().replace(/[\s\p{P}\p{S}]/gu,'').replace(/^(?:兼职|全职|实习|实习兼职|临时工)+/,'');
function detail(expected){
 const nodes=[...document.querySelectorAll(DESC)].filter(e=>shown(e)&&text(e).length>=40&&!skip(e));
 const unique=nodes.filter(e=>!nodes.some(n=>n!==e&&e.contains(n)));if(!unique.length)return null;
 const jd=unique.map(text).join('\n').slice(0,3500);
 const candidates=[...document.querySelectorAll('h1,h2,h3,.job-name,.job-title,.job-banner .name,.job-detail-header .name')].filter(shown).map(text);
 const want=normTitle(expected.title);
 const title=candidates.find(t=>normTitle(t)===want)||'';
 const company=cleanCompany(first(document,'.sider-company .company-info,.sider-company .company-name,.job-banner .company-name,.job-detail .company-name,.job-detail-header .company-name'));
 const sal=first(document,'.job-banner .salary,.job-detail .salary,.job-detail-header .salary,.salary');
 let link='';if(/\/job_detail\//.test(location.pathname))link=location.origin+location.pathname;
 return {title,company,salary:sal,jd,link};
}
let busy=false,lastCapture='',lastDiagnostic='',lastFailed='';
function closeInline(){const jd=[...document.querySelectorAll(DESC)].filter(e=>visible(e)&&text(e).length>=40&&!skip(e));const wrappers=[...new Set(jd.map(e=>e.closest('[role=dialog],.job-detail-dialog,.job-detail-popup,.job-detail-modal,.job-detail-drawer,.dialog-wrap,.dialog-container,.el-dialog,.el-drawer,.boss-dialog')).filter(Boolean))];if(wrappers.length!==1)return false;const candidates=[...wrappers[0].querySelectorAll('button[aria-label="关闭"],button[aria-label="Close"],.dialog-close,.close-btn,.icon-close,.el-dialog__close,.el-drawer__close-btn,.boss-dialog-close')].filter(visible).filter(e=>!e.disabled);if(candidates.length===1){candidates[0].click();return true;}return false;}
async function capture(){if(busy)return;busy=true;try{const r=await chrome.runtime.sendMessage({type:'jobPending'});if(!r?.pending)return;const p=r.pending,d=detail(p.meta);const flags=C.jobDiagnostic(p.meta,d);const dt=JSON.stringify([p.at,flags]);if(dt!==lastDiagnostic){lastDiagnostic=dt;await chrome.runtime.sendMessage({type:'jobDiagnostic',detail:d?{title:d.title,company:d.company,salary:d.salary,jd:d.jd.length>=40?'x'.repeat(40):'',link:d.link}:null}).catch(()=>{});}if(!d)return;if(!C.jobMatches(p.meta,d)){if(p.at!==lastFailed){lastFailed=p.at;await chrome.runtime.sendMessage({type:'jobFailed',key:p.meta.key,reason:'mismatch'}).catch(()=>{});}return;}const tag=JSON.stringify([p.at,d.title,d.company,d.jd]);if(tag===lastCapture)return;const ret=await chrome.runtime.sendMessage({type:'jobCapture',detail:d});if(ret?.ok){lastCapture=tag;if(ret.returnToChat&&history.length>1)history.back();else if(ret.closeInline&&!closeInline())await chrome.runtime.sendMessage({type:'jobCloseFailed',key:p.meta.key}).catch(()=>{});}}catch{}finally{busy=false;}}
globalThis.BossJobs={findView,meta,capture};
setInterval(capture,/\/job_detail\//.test(location.pathname)?400:1000);document.addEventListener('visibilitychange',capture);
})();
