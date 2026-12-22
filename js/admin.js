import {createClient} from 'https://esm.sh/@supabase/supabase-js@2';
import {SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY} from './supabase-config.js';
import {page,form,search,list,action,executionCell,notice} from '../common_v2/assemblies/components.js';
import {control,tableContentCell,esc} from '../common_v2/atoms/interactive.js';
import {bindActions,bindInputs,syncDirtyButton} from '../common_v2/atoms/actions.js';
import {sortColumnRecords} from '../common_v2/atoms/query-state.js';
import {confirmSave,confirmSaveComplete} from '../common_v2/atoms/confirm-save.js';
import {confirmCancelWork} from '../common_v2/atoms/cancel-work.js';
import {invokeAccount} from './account-api.js';
import {supportScreen,canCreate,validPurpose,validEnd,statusOf,openState,canEnter} from './support.js?v=20261214-viewport1';
import {compareFields,formatChangeReview} from '../common_v2/atoms/change-review.js';
import {MAX_PAGE_SIZE,paginateAdmin,fitAdminPageSize} from './admin-layout.js?v=20261214-viewport1';
const client=createClient(SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY,{auth:{storageKey:'next-erp-system-admin'}});
const $=id=>document.getElementById(id), app=$('app'), auth=$('auth-panel'), status=$('portal-status');
let companies=[],rows=[],mode='companies',company='',draft={},original={},employee=null,busy=false,sort={key:'company_code',dir:1},pn=1,allowed=false;
let category='',searchExpanded=true,masterModules=[],bootstrap=null,approvalUrl='',approvalExpires='';
let supportView='list',supportSelected=null,supportLogs=[],supportMore=false,supportFresh=false;
let pageSize=MAX_PAGE_SIZE,fitFrame=0;
const isList=()=>allowed&&(['companies','modules','modulemaster','users'].includes(mode)||(mode==='support'&&supportView==='list'));
function scheduleFit(){
 if(fitFrame)cancelAnimationFrame(fitFrame);
 fitFrame=requestAnimationFrame(()=>{fitFrame=0;fitList()});
}
function fitList(){
 if(!isList())return;
 const size=fitAdminPageSize(app);
 if(size===null||size===pageSize)return;
 const first=(pn-1)*pageSize;
 // Preserve unsent filter choices and staged checkbox changes during viewport-only reflow.
 const selections=[...app.querySelectorAll('.cv2-search-disclosure__fields select')].map(el=>el.value);
 pageSize=size;pn=Math.floor(first/pageSize)+1;
 render(false);
 app.querySelectorAll('.cv2-search-disclosure__fields select').forEach((el,i)=>{if(selections[i]!==undefined&&[...el.options].some(o=>o.value===selections[i]))el.value=selections[i]});
}
const supportTabs=new Map();
let supportRefreshPending=false;
const accountModes=['users','account','bootstrap-create','account-email','approval'];
const today=()=>new Date(Date.now()+9*3600000).toISOString().slice(0,10);
const canBootstrap=()=>!!bootstrap&&companies.some(c=>String(c.id)===company&&c.active_yn==='Y');
const codeOptions=domain=>(bootstrap?.codes??[]).filter(c=>c.domain===domain).map(c=>({value:c.code,label:c.name}));
const emailValid=v=>/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test((v||'').trim());
const labels={companies:'사용회사관리',modules:'사용모듈관리',users:'회사관리자관리',support:'유지보수관리'};
const portalLink=code=>'https://hufam.github.io/hbh-portal/?company='+encodeURIComponent(code);
const flags=['Y','N'];
const msg=(s='',error=false)=>{status.textContent=s;status.classList.toggle('error',error);scheduleFit()};
async function rpc(name,args={}){const {data,error}=await client.rpc(name,args);if(error)throw error;return data;}
let guideWindow=null;const operationGuide={open(){if(guideWindow&&!guideWindow.closed){guideWindow.focus();return}guideWindow=window.open('./operation-guide.html','hbh-system-operation-guide','popup,width=1450,height=900,resizable=yes,scrollbars=yes');if(!guideWindow)location.href='./operation-guide.html'},close(){if(guideWindow&&!guideWindow.closed)guideWindow.close();guideWindow=null}};
$('operation-guide-button').onclick=()=>{if(allowed)operationGuide.open()};
async function verify(){if(await rpc('fn_is_system_admin')!==true)throw Error('시스템 관리자 권한 없음');}
function login(message=''){operationGuide.close();$('operation-guide-button').hidden=true;allowed=false;app.hidden=true;app.replaceChildren();$('logout-button').hidden=true;$('user-label').textContent='';auth.hidden=false;auth.innerHTML='<div class="login-card"><div class="login-brand">HBH ERP</div><h2>시스템 관리자 로그인</h2><form id="login-form"><label for="email">이메일</label><input id="email" type="email" autocomplete="username" required><label for="pw">비밀번호</label><input id="pw" type="password" autocomplete="current-password" required><button id="login-button">로그인</button></form></div>';msg(message,!!message);$('login-form').onsubmit=async e=>{e.preventDefault();$('login-button').disabled=true;try{const {error}=await client.auth.signInWithPassword({email:$('email').value.trim(),password:$('pw').value});if(error)throw error;await start();}catch{await client.auth.signOut({scope:'local'});login('로그인 또는 시스템 관리자 권한 확인 실패');}};}
async function start(){await verify();allowed=true;$('operation-guide-button').hidden=false;auth.hidden=true;auth.replaceChildren();app.hidden=false;$('logout-button').hidden=false;$('user-label').textContent='시스템관리자';await load('companies');}
async function load(next=mode){
 await verify(); companies=await rpc('rpc_admin_company_query');
 if(!companies.some(c=>String(c.id)===company))company=String(companies[0]?.id??'');
 mode=next; supportFresh=false; supportView='list';supportSelected=null;supportLogs=[];supportMore=false; bootstrap=null; approvalUrl=''; approvalExpires=''; rows=[];draft={};original={};employee=null;render();
 if(['modules','modulemaster'].includes(mode))masterModules=await rpc('rpc_admin_module_query');
 if(mode==='modulemaster')rows=masterModules;
 else if(mode==='companies')rows=companies;
 else if(company&&mode==='modules')rows=await rpc('rpc_admin_company_module_query',{p_company_id:Number(company)});
 else if(company&&mode==='support'){rows=await rpc('rpc_support_request_query',{p_company_id:Number(company)})??[];supportFresh=true;}
 else if(company&&mode==='users'){
  rows=await rpc('rpc_system_company_admin_query',{p_company_id:Number(company)});
  if(companies.some(c=>String(c.id)===company&&c.active_yn==='Y')&&!rows.some(r=>r.effective_admin)){
   bootstrap=await rpc('rpc_system_company_bootstrap_query',{p_company_id:Number(company)});
  }
 }
 draft={};original={};employee=null;sort={key:mode==='companies'?'company_code':['modules','modulemaster'].includes(mode)?'display_order':'emp_no',dir:1};pn=1;render();
}
const fields=[{id:'company_code',label:'회사코드',required:true},{id:'company_name',label:'회사명',required:true},{id:'active_yn',label:'사용',type:'select',options:flags,includeEmptyOption:false}];
const col=(key,label)=>({key,label});
const companyField={id:'company',label:'사용회사',type:'select',options:[],includeEmptyOption:false};
const categoryOf=r=>r.category||masterModules.find(m=>m.module_code===r.module_code)?.category||'미분류';
const masterFields=[{id:'module_code',label:'모듈코드',required:true},{id:'module_name',label:'모듈명',required:true},{id:'category',label:'Category',required:true},{id:'display_order',label:'순서',type:'number',required:true},{id:'dev_status',label:'개발상태',type:'select',options:[{value:'PLANNED',label:'개발예정'},{value:'COMPLETED',label:'개발완료'}],includeEmptyOption:false},{id:'web_url',label:'WEB 주소',width:'wide'},{id:'active_yn',label:'사용',type:'select',options:flags,includeEmptyOption:false}];
const dirty=()=>JSON.stringify(draft)!==JSON.stringify(original);
function valid(){if(['modulecreate','moduleedit'].includes(mode))return /^[a-z][a-z0-9]*$/.test(draft.module_code||'')&&!!draft.module_name?.trim()&&!!draft.category?.trim()&&String(draft.display_order).trim()!==''&&Number.isInteger(Number(draft.display_order))&&Number(draft.display_order)>=0&&(!draft.web_url||/^https:\/\/[^\s]+$/.test(draft.web_url))&&(draft.dev_status!=='COMPLETED'||!!draft.web_url)&&dirty();if(mode==='create')return !!draft.company_name?.trim();if(mode==='edit')return !!draft.company_name?.trim()&&flags.includes(draft.active_yn)&&dirty();if(mode==='account')return canBootstrap()&&draft.method==='new'&&draft.password?.length>=12&&draft.password.length<=128&&draft.verified==='Y';if(mode==='bootstrap-create')return canBootstrap()&&!!draft.emp_name?.trim()&&emailValid(draft.email)&&codeOptions('DEPT').some(c=>c.value===draft.dept_code)&&codeOptions('JOB_GRADE').some(c=>c.value===draft.job_grade)&&!!draft.hire_date;if(mode==='account-email')return canBootstrap()&&emailValid(draft.email)&&dirty();return dirty();}
function render(refit=true){if(!allowed)return;let children=[],tools=[];const nav=Object.entries(labels).map(([k,v])=>action(v,'nav:'+k,{variant:(mode===k||(k==='users'&&accountModes.includes(mode))||(k==='modules'&&['modulemaster','modulecreate','moduleedit'].includes(mode)))?'primary':'secondary'}));children.push(form({title:'시스템관리 메뉴',fields:[],tools:nav}));if(mode==='users'||(mode==='support'&&supportView==='list')){children.push(form({title:'사용회사 선택',fields:[{...companyField,options:companies.map(c=>({value:String(c.id),label:c.company_code+' | '+c.company_name}))}],values:{company}}));}
if(['modules','modulemaster','modulecreate','moduleedit'].includes(mode))children.push(form({title:'사용모듈관리',fields:[],tools:[action('모듈 기본정보관리','nav:modulemaster',{variant:mode==='modules'?'secondary':'primary'}),action('회사별 사용모듈관리','nav:modules',{variant:mode==='modules'?'primary':'secondary'})]}));
if(['modules','modulemaster'].includes(mode)){const categories=[...new Set(rows.map(categoryOf))];children.push(search({title:'검색조건',expanded:searchExpanded,fields:[...(mode==='modules'?[{...companyField,width:'wide',options:companies.map(c=>({value:String(c.id),label:c.company_code+' | '+c.company_name}))}]:[]),{id:'module_category',label:'Category',type:'select',includeEmptyOption:false,options:[{value:'',label:'전체'},...categories.map(c=>({value:c,label:c}))]}],values:{company,module_category:category},tools:[action('검색','module-search',{variant:'primary'})]}));}
if(['modulecreate','moduleedit'].includes(mode)){const edit=mode==='moduleedit';children.push(form({title:edit?'모듈 수정':'모듈 등록',meta:edit?original.module_code:'',fields:edit?masterFields.slice(1):masterFields,values:draft,tools:[action(edit?'수정취소':'등록취소','master-cancel'),action(edit?'수정저장':'등록저장','master-save',{variant:'primary',disabled:!valid()})]}));}
else if(mode==='create'||mode==='edit'){const edit=mode==='edit';children.push(form({title:edit?'회사정보 수정':'회사정보 등록',fields:edit?fields.slice(1):[fields[1]],values:draft,meta:edit?original.company_code:'',tools:[action(edit?'수정취소':'등록취소','cancel'),action(edit?'수정저장':'등록저장','save',{variant:'primary',disabled:!valid()})]}));}
else if(mode==='bootstrap-create'){
 children.push(form({title:'최초 관리자 사원등록',meta:'ADMIN 설정 전용 · 사번 자동 생성',fields:[{id:'emp_name',label:'성명',required:true},{id:'email',label:'업무용 이메일',type:'email',required:true,width:'wide'},{id:'dept_code',label:'부서',type:'select',options:codeOptions('DEPT'),required:true},{id:'job_grade',label:'직급',type:'select',options:codeOptions('JOB_GRADE'),required:true},{id:'hire_date',label:'입사일',type:'date',required:true}],values:draft,tools:[action('등록취소','cancel'),action('등록저장','save',{variant:'primary',disabled:!valid()})],noticeText:'시스템관리용 이메일과 다른 업무용 이메일을 사용하십시오. 사원 등록 후 계정 설정을 진행합니다.'}));
}
else if(mode==='account-email'){
 children.push(form({title:'미연결 사원 이메일 정정',meta:esc(employee.emp_no+' | '+employee.emp_name),fields:[{id:'email',label:'업무용 이메일',type:'email',required:true,width:'wide'}],values:draft,tools:[action('수정취소','cancel'),action('수정저장','save',{variant:'primary',disabled:!valid()})]}));
}
else if(mode==='account'){
 const existing=draft.method==='existing';
 children.push(form({title:'최초 회사 ADMIN 계정 설정',meta:esc(employee.emp_no+' | '+employee.emp_name+' | '+(employee.email||'')),fields:[{id:'method',label:'계정 설정 방법',type:'select',options:[{value:'new',label:'신규 인증계정 생성'},{value:'existing',label:'기존 업무계정 연결'}],includeEmptyOption:false},...(!existing?[{id:'password',label:'초기 비밀번호 (12~128자)',type:'password',required:true},{id:'verified',label:'이메일 소유 확인 및 동의',type:'select',options:[{value:'N',label:'미확인'},{value:'Y',label:'확인 완료'}],includeEmptyOption:false}]:[])],values:draft,tools:[action('등록취소','cancel'),existing?action('본인 승인 링크 생성','prepare-link',{variant:'primary',disabled:!emailValid(employee.email)}):action('ADMIN 계정 생성','save',{variant:'primary',disabled:!valid()})],noticeText:existing?'기존 계정의 비밀번호를 입력받지 않습니다. 계정 소유자에게 승인 링크를 전달하십시오.':'시스템관리용 AUTH는 연결할 수 없습니다. 권한은 ADMIN으로 고정됩니다.'}));
}
else if(mode==='approval'){
 children.push(form({title:'본인 승인 링크',fields:[],tools:[action('승인 링크 복사','copy-approval',{variant:'primary'}),action('목록으로','cancel')],noticeText:'계정 소유자에게 링크를 안전하게 전달하십시오. 유효기간 30분, 만료: '+approvalExpires+' / 승인 완료 후 목록을 새로 조회하십시오.'}));
 children.push('<div class="cv2-card" style="padding:12px;overflow-wrap:anywhere"><label for="approval-url">승인 링크</label><textarea id="approval-url" readonly rows="4" style="width:100%;margin-top:6px">'+esc(approvalUrl)+'</textarea></div>');
}
else if(mode==='support'){const c=companies.find(x=>String(x.id)===company);if(c){if(supportView==='list')pn=paginateAdmin(rows,pn,pageSize).pageNumber;children.push(...supportScreen({company:c,rows,view:supportView,selected:supportSelected,draft,logs:supportLogs,more:supportMore,pageNumber:pn,pageSize,fresh:supportFresh}));}else children.push(notice('사용회사를 먼저 등록하십시오.'));}
else {let columns,extraColumns=[],extraCells,display=rows;if(mode==='companies'){columns=[col('company_code','회사코드'),col('company_name','회사명'),col('active_yn','사용'),col('portal_url','접속 URL')];display=rows.map(r=>({...r,portal_url:portalLink(r.company_code)}));tools=[action('등록','create',{variant:'primary'})];extraColumns=[{label:'실행'}];extraCells=r=>[executionCell([action('복사','copy:'+r.id),action('수정','edit:'+r.id),action('관리자 설정','company-admin:'+r.id)])];}else if(mode==='modulemaster'){columns=[col('category','Category'),col('module_code','모듈코드'),col('module_name','모듈명'),col('display_order','순서'),{...col('dev_status','개발상태'),render:v=>v==='COMPLETED'?'개발완료':'개발예정'},col('web_url','WEB 주소'),col('active_yn','사용')];display=rows.filter(r=>!category||r.category===category);tools=[action('등록','master-create',{variant:'primary'})];extraColumns=[{label:'실행'}];extraCells=r=>[executionCell([action('수정','master-edit:'+r.module_code),action('삭제','master-delete:'+r.module_code,{disabled:r.dev_status==='COMPLETED'})])];}else if(mode==='modules'){columns=[col('category','Category'),col('module_code','모듈코드'),col('module_name','모듈명'),col('display_order','순서')];display=rows.map(r=>({...r,category:categoryOf(r),active_yn:draft[r.module_code]??r.active_yn})).filter(r=>!category||r.category===category);columns.push({...col('active_yn','사용'),render:(v,r)=>`<label class="cv2-auth-permission${Object.hasOwn(draft,r.module_code)?' is-changed':''}"><span>${v==='Y'?'사용':'미사용'}</span><input type="checkbox" data-module="${esc(r.module_code)}" aria-label="${esc(r.module_name+' 사용 여부')}" ${v==='Y'?'checked':''}></label>`});tools=[action('전체사용','module-all-y'),action('전체미사용','module-all-n'),action('수정취소','module-cancel',{disabled:!dirty()}),action('수정저장','module-save',{variant:'primary',disabled:!dirty()})];}else{columns=[col('emp_no','사번'),col('emp_name','관리자명'),col('email','이메일'),col('user_role','권한'),col('access_active_yn','접속 사용'),col('admin_status','유효 관리자')];display=rows.map(r=>({...r,admin_status:r.system_account?'시스템 계정 (업무 제외)':r.effective_admin?'정상':'미활성'}));}const p=paginateAdmin(sortColumnRecords(display,sort),pn,pageSize);pn=p.pageNumber;children.push(list({title:mode==='modulemaster'?'모듈 기본정보관리':labels[mode],meta:'전체 '+display.length+'건',columns,records:p.records,sort,extraColumns,extraCells,tools,pageNumber:pn,pages:p.pages}));
 if(mode==='users'){
  if(canBootstrap()){
   const candidates=bootstrap.employees??[];
   children.push(list({title:'최초 회사 ADMIN 설정 / 복구',meta:'미연결 사원 '+candidates.length+'명',columns:[col('emp_no','사번'),col('emp_name','성명'),col('email','업무용 이메일')],records:candidates,extraColumns:[{label:'실행'}],extraCells:r=>[executionCell([action('이메일 정정','email:'+r.employee_id),action('계정 설정','account:'+r.employee_id,{disabled:!emailValid(r.email)})])],tools:[action('최초 관리자 사원등록','bootstrap-create',{variant:'primary',disabled:!codeOptions('DEPT').length||!codeOptions('JOB_GRADE').length})]}));
  }else children.push(notice(!company?'사용회사를 먼저 등록하십시오.':rows.some(r=>r.effective_admin)?'유효한 회사 ADMIN이 설정되어 있습니다. 이후 사용자관리는 해당 회사 ERP에서 수행합니다.':'비활성 회사는 관리자 설정을 할 수 없습니다.'));
 }
}
app.innerHTML=page({title:(['modulemaster','modulecreate','moduleedit'].includes(mode)?labels.modules:labels[mode])|| (accountModes.includes(mode)?labels.users:'사용회사관리'),primary:[],hiddenHeaderActions:['reset','close'],children});const pw=app.querySelector('[data-key="password"]');if(pw)pw.autocomplete='new-password';const disclosure=app.querySelector('.cv2-search-disclosure');if(disclosure)disclosure.addEventListener('toggle',()=>{const changed=searchExpanded!==disclosure.open;searchExpanded=disclosure.open;if(changed)scheduleFit();});if(refit)scheduleFit();}
function cancelOK(){return !dirty()||confirmCancelWork(['create','account','bootstrap-create'].includes(mode)?'register':'edit',true);}
// Refresh the server-authoritative state without resetting filters or unsaved forms.
async function refreshSupportRows() {
 const requestedCompany=company;
 try {
  const next=await rpc('rpc_support_request_query',{p_company_id:Number(requestedCompany)});
  if(!allowed||mode!=='support'||company!==requestedCompany)return false;
  if(!Array.isArray(next))throw Error('유지보수 상태 확인 실패');
  const changed=!supportFresh||JSON.stringify(rows)!==JSON.stringify(next);
  rows=next;supportFresh=true;
  // Close a support window opened by this admin if its exact request is no longer ACTIVE.
  for(const [key,entry] of supportTabs){
   if(entry.tab.closed){supportTabs.delete(key);continue;}
   if(String(entry.companyId)!==requestedCompany)continue;
   const current=rows.find(x=>x.request_id===key);
   if(!current||statusOf(current)!=='ACTIVE'||!canEnter(current)){
    try{entry.tab.close()}catch{}supportTabs.delete(key);
   }
  }
  if(changed&&(supportView==='list'||supportView==='detail'))render();
  return true;
 }catch(error){
  if(allowed&&mode==='support'&&company===requestedCompany){
   const changed=supportFresh;supportFresh=false;
   if(changed&&(supportView==='list'||supportView==='detail'))render();
   msg('유지보수 상태를 확인할 수 없습니다. ERP 접속을 차단합니다.',true);
  }
  return false;
 }
}
async function pollSupport(force=false){
 if(!allowed||mode!=='support'||!company||!['list','detail'].includes(supportView))return;
 if(force)supportRefreshPending=true;
 if(busy||(!supportRefreshPending&&document.hidden))return;
 supportRefreshPending=false;
 busy=true;try{await refreshSupportRows();}finally{busy=false;if(supportRefreshPending)void pollSupport(true);}
}
try {
 const supportChannel=new BroadcastChannel('hbh_support_changed_v1');
 supportChannel.onmessage=event=>{if(event.data?.type==='SUPPORT_CHANGED')void pollSupport(true)};
} catch {}
window.setInterval(()=>{void pollSupport()},5000);
window.addEventListener('focus',()=>{void pollSupport(true)});
window.addEventListener('pageshow',()=>{void pollSupport(true)});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)void pollSupport(true)});
async function supportAction(a){
 const c=companies.find(x=>String(x.id)===company); if(!c)return;
 const parts=a.split(':');const op=parts[1];const id=parts[2]||supportSelected;
 if(op==='back'){if(cancelOK())await load('support');return;}
 if(op==='create'){if(!canCreate(c,rows))return;supportView='create';draft={support_mode:'READ',support_purpose:''};original={...draft};render();return;}
 if(op==='save'){if(supportView!=='create'||!validPurpose(draft)||!canCreate(c,rows))return;if(!confirmSave(c.company_name+' 유지보수 요청을 등록하시겠습니까?'))return;await rpc('rpc_support_request_create',{p_company_id:Number(c.id),p_purpose:draft.support_purpose.trim(),p_requested_mode:draft.support_mode});await load('support');msg('유지보수 요청이 등록되었습니다. 회사 ADMIN 승인이 필요합니다.');return;}
 const r=rows.find(x=>x.request_id===id); if(!r)return;
 if(op==='enter'){
  if(!supportFresh||!canEnter(r)||c.active_yn!=='Y'){await refreshSupportRows();return;}
  if(statusOf(r)==='APPROVED'&&!confirmSave(c.company_name+' 유지보수를 시작하시겠습니까?'))return;
  // Reserve the popup synchronously, but never navigate to ERP before BOTH server checks pass.
  const tab=window.open('about:blank','hbh_support_'+id.replace(/-/g,'_'));
  if(!tab){msg('팝업이 차단되었습니다. 새 탭을 허용하십시오.',true);return;}
  supportTabs.delete(id);
  try{
   if(!await refreshSupportRows())throw Error('유지보수 상태 확인 실패');
   const current=rows.find(x=>x.request_id===id);
   if(!current||!canEnter(current)||String(current.company_id)!==String(c.id))throw Error('유효한 승인 없음');
   await rpc('rpc_support_request_start',{p_request_id:id});
   const access=await rpc('rpc_support_company_list');
   const permitted=Array.isArray(access)&&access.some(x=>x.request_id===id&&String(x.company_id)===String(c.id)&&x.company_code===c.company_code&&x.user_role==='SUPPORT_'+current.approved_mode&&Date.parse(x.expires_at)>Date.now());
   if(!permitted)throw Error('유효한 승인 없음');
   const url=new URL(portalLink(c.company_code));url.searchParams.set('support','1');url.searchParams.set('request',id);
   tab.location.replace(url.href);supportTabs.set(id,{tab,companyId:c.id});tab.focus();
  }catch(error){
   try{tab.close()}catch{}supportTabs.delete(id);
   await refreshSupportRows();
   msg('ERP 접속 차단: '+(error.message||'유효한 승인 확인 실패'),true);return;
  }
  if(await refreshSupportRows()&&supportTabs.has(id))msg('유지보수 접속을 시작했습니다. 승인기간 및 권한을 준수하십시오.');return;
 }
 if(op==='detail'){const result=await rpc('rpc_support_work_log_query',{p_request_id:id,p_before_id:null});supportSelected=id;supportView='detail';supportLogs=result??[];supportMore=supportLogs.length===200;draft={};original={};render();return;}
 if(op==='more'&&supportView==='detail'&&supportMore&&supportLogs.length){const result=await rpc('rpc_support_work_log_query',{p_request_id:id,p_before_id:supportLogs.at(-1).id});supportLogs.push(...(result??[]));supportMore=(result??[]).length===200;render();return;}
 if(op==='end'&&openState(statusOf(r))){supportSelected=id;supportView='end';draft={support_note:''};original={...draft};render();return;}
 if(op==='end-save'&&supportView==='end'&&validEnd(draft,r)){if(!confirmSave(statusOf(r)==='PENDING'?'요청을 취소하시겠습니까?':'유지보수를 종료하고 접근권한을 회수하시겠습니까?'))return;await rpc('rpc_support_request_end',{p_request_id:id,p_note:draft.support_note.trim()||null});await load('support');msg('유지보수 요청 상태가 변경되었습니다.');}
}
async function run(a,b){if(busy||!allowed)return;busy=true;try{msg();if(mode==='support'&&a.startsWith('support:')){await supportAction(a);return;}if(a==='module-search'){const selects=app.querySelectorAll('.cv2-search-disclosure select');const nextCategory=selects[selects.length-1]?.value??'';const nextCompany=mode==='modules'?selects[0]?.value??company:company;if(nextCompany!==company){if(!cancelOK())return;company=nextCompany;category=nextCategory;await load();}else{category=nextCategory;pn=1;render();}return;}if(b.dataset.sort){sort={key:b.dataset.sort,dir:sort.key===b.dataset.sort?-sort.dir:1};render();return;}if(a==='prev'||a==='next'){pn+=a==='prev'?-1:1;render();return;}if(a.startsWith('nav:')||a==='refresh'){if(cancelOK())await load(a==='refresh'?(['modulecreate','moduleedit'].includes(mode)?'modulemaster':accountModes.includes(mode)?'users':['create','edit'].includes(mode)?'companies':mode):a.slice(4));return;}if(a==='master-create'){mode='modulecreate';draft={module_code:'',module_name:'',category:'',display_order:'',dev_status:'PLANNED',web_url:'',active_yn:'Y'};original={...draft};render();return;}if(a.startsWith('master-edit:')){const r=rows.find(r=>r.module_code===a.slice(12));if(!r)return;mode='moduleedit';draft={...r};original={...r};render();return;}if(a==='master-cancel'){if(cancelOK())await load('modulemaster');return;}if(a==='master-save'&&valid()){if(mode==='modulecreate'&&masterModules.some(r=>r.module_code===draft.module_code)){msg('이미 등록된 모듈코드입니다.',true);return;}if(!confirmSave(mode==='moduleedit'?formatChangeReview(compareFields(masterFields,original,draft)):draft.module_name+' 등록하시겠습니까?'))return;await rpc('rpc_admin_module_save',{p_items:[Object.fromEntries(masterFields.map(f=>[f.id,draft[f.id]]))]});confirmSaveComplete('저장되었습니다.');await load('modulemaster');return;}if(a.startsWith('master-delete:')){const code=a.slice(14);if(!confirmSave(code+' 모듈을 삭제하시겠습니까?'))return;await rpc('rpc_admin_module_delete',{p_module_code:code});confirmSaveComplete('삭제되었습니다.');await load('modulemaster');return;}if(a.startsWith('company-admin:')){company=a.slice(14);await load('users');return;}if(a.startsWith('copy:')){const r=companies.find(c=>String(c.id)===a.slice(5));if(r){await navigator.clipboard.writeText(portalLink(r.company_code));msg('접속 URL이 복사되었습니다.');}return;}if(a==='create'){mode='create';draft={company_name:''};original={...draft};render();return;}if(a.startsWith('edit:')){const r=companies.find(c=>String(c.id)===a.slice(5));if(!r)return;mode='edit';draft={...r};original={...r};render();return;}if(a==='bootstrap-create'&&canBootstrap()){mode='bootstrap-create';draft={emp_name:'',email:'',dept_code:'',job_grade:'',hire_date:today()};original={...draft};render();return;}
if((a.startsWith('account:')||a.startsWith('email:'))&&canBootstrap()){
 const isEmail=a.startsWith('email:');employee=bootstrap.employees.find(r=>String(r.employee_id)===a.split(':')[1]);if(!employee)return;
 mode=isEmail?'account-email':'account';draft=isEmail?{email:employee.email||''}:{method:'new',password:'',verified:'N'};original={...draft};render();return;
}
if(a==='prepare-link'&&mode==='account'&&draft.method==='existing'&&canBootstrap()&&employee){
 if(!confirmSave(employee.emp_name+' / ADMIN 기존 업무계정 승인 링크를 생성하시겠습니까?'))return;
 const result=await invokeAccount(client,{action:'prepare_link',company_id:Number(company),employee_id:Number(employee.employee_id),user_role:'ADMIN'});
 if(typeof result.approval!=='string'||!result.approval)throw Error('승인 링크 생성 결과를 확인하십시오.');
 const url=new URL('./account-link.html',location.href);url.hash=new URLSearchParams({approval:result.approval}).toString();approvalUrl=url.href;approvalExpires=new Date(result.expires_at).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'});draft={};original={};mode='approval';render();return;
}
if(a==='copy-approval'&&mode==='approval'&&approvalUrl){await navigator.clipboard.writeText(approvalUrl);msg('본인 승인 링크가 복사되었습니다.');return;}
if(a==='cancel'){if(cancelOK())await load(accountModes.includes(mode)?'users':'companies');return;}
if(a==='module-all-y'||a==='module-all-n'){const v=a==='module-all-y'?'Y':'N';draft=Object.fromEntries(rows.filter(r=>r.active_yn!==v).map(r=>[r.module_code,v]));render();return;}if(a==='module-cancel'){if(cancelOK()){draft={};original={};render();}return;}if(a==='module-save'){const items=Object.entries(draft).map(([module_code,active_yn])=>({module_code,active_yn}));if(!items.length||!confirmSave(items.map(x=>rows.find(r=>r.module_code===x.module_code).module_name+': '+rows.find(r=>r.module_code===x.module_code).active_yn+' → '+x.active_yn).join('\n')+'\n저장하시겠습니까?'))return;await rpc('rpc_admin_company_module_save',{p_company_id:Number(company),p_items:items});confirmSaveComplete('저장되었습니다.');await load('modules');return;}if(a==='save'&&valid()){
 const current=mode;
 const prompt=current==='edit'?formatChangeReview(compareFields(fields,original,draft)):current==='account'?employee.emp_no+' '+employee.emp_name+' / ADMIN 계정을 생성하시겠습니까?':current==='account-email'?'업무용 이메일을 정정하시겠습니까?':current==='bootstrap-create'?draft.emp_name+' 최초 관리자 사원을 등록하시겠습니까?':draft.company_name+' 등록하시겠습니까?';
 if(!confirmSave(prompt))return;
 if(current==='create')await rpc('rpc_admin_company_insert',{p_company_name:draft.company_name});
 else if(current==='edit')await rpc('rpc_admin_company_update',{p_company_id:original.id,p_company_name:draft.company_name,p_active_yn:draft.active_yn});
 else if(current==='bootstrap-create')await rpc('rpc_system_company_bootstrap_employee',{p_company_id:Number(company),p_emp_name:draft.emp_name,p_email:draft.email,p_dept_code:draft.dept_code,p_job_grade:draft.job_grade,p_hire_date:draft.hire_date});
 else if(current==='account-email')await rpc('rpc_company_account_email_set',{p_company_id:Number(company),p_employee_id:Number(employee.employee_id),p_email:draft.email});
 else if(current==='account'){
  const password=draft.password;draft.password='';draft.verified='N';render();
  await invokeAccount(client,{action:'create',company_id:Number(company),employee_id:Number(employee.employee_id),user_role:'ADMIN',password,email_verified_by_admin:true});
 }
 confirmSaveComplete(current==='bootstrap-create'?'사원 등록 완료. 목록에서 계정 설정을 진행하십시오.':'저장되었습니다.');await load(accountModes.includes(current)?'users':'companies');
}}catch(e){msg(e.message||'처리 실패',true);}finally{busy=false;if(supportRefreshPending)void pollSupport(true);}}
window.addEventListener('resize',scheduleFit);
bindActions(app,run);bindInputs(app,async(e,t)=>{if(busy)return;if(t.closest('.cv2-search-disclosure')&&['modules','modulemaster'].includes(mode))return;if((t.dataset.filter||t.dataset.key)==='module_category'){if(e.type==='change'){category=t.value;pn=1;render();}return;}if((t.dataset.filter||t.dataset.key)==='company'){if(e.type!=='change')return;if(!cancelOK()){t.value=company;return;}busy=true;try{company=t.value;await load();}catch(x){msg(x.message,true);}finally{busy=false;}return;}if(t.dataset.module){if(e.type!=='change')return;const k=t.dataset.module,v=t.checked?'Y':'N';if(v===rows.find(r=>r.module_code===k)?.active_yn)delete draft[k];else draft[k]=v;const label=t.closest('label');label.classList.toggle('is-changed',Object.hasOwn(draft,k));label.querySelector('span').textContent=t.checked?'사용':'미사용';syncDirtyButton(app,'module-save',dirty());syncDirtyButton(app,'module-cancel',dirty());return;}if(mode==='support'&&t.dataset.key?.startsWith('support_')){draft[t.dataset.key]=t.value;if(supportView==='create')syncDirtyButton(app,'support:save',validPurpose(draft)&&canCreate(companies.find(x=>String(x.id)===company),rows));else if(supportView==='end')syncDirtyButton(app,'support:end-save',validEnd(draft,rows.find(x=>x.request_id===supportSelected)));return;}if(t.dataset.key){if(mode==='account'&&t.dataset.key==='method'){if(e.type!=='change')return;draft={method:t.value,password:'',verified:'N'};render();return;}draft[t.dataset.key]=t.value;syncDirtyButton(app,['modulecreate','moduleedit'].includes(mode)?'master-save':'save',valid());}});
$('logout-button').onclick=async()=>{if(busy)return;if(!cancelOK())return;await client.auth.signOut({scope:'local'});login();};
(async()=>{try{const {data}=await client.auth.getSession();if(data.session)await start();else login();}catch{await client.auth.signOut({scope:'local'});login('시스템 관리자 인증이 필요합니다.');}})();
