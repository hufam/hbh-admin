// ERP operation guide V2 R5: central document links, independent card scrolling.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from './supabase-config.js'

const $ = id => document.getElementById(id)
const labels = { DESIGN:'설계기준', USAGE:'사용설명', NOTICE:'주의사항', ADMIN:'SYSTEM ADMIN' }
const roles = ['ADMIN']
const dateFormat = new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',dateStyle:'medium',timeStyle:'short'})
const fmt = value => { const d = new Date(value); return value && !Number.isNaN(d.getTime()) ? dateFormat.format(d) : '—' }
const visible = (id,on) => { $(id).hidden = !on }
const msg = (text='',error=false) => { $('message').textContent=text; $('message').classList.toggle('error',error) }
const node = (tag,text) => { const e=document.createElement(tag); if(text!==undefined)e.textContent=text; return e }
const validId = value => Number.isSafeInteger(Number(value)) && Number(value)>0
const urlNotice = new URLSearchParams(location.search).get('notice')
const urlGuide = new URLSearchParams(location.search).get('guide')
let client, userId=null, role=null, rows=[], category=null, selected=null, draft=null, historySeq=0, epoch=0, loading=false, saving=false, initialized=false, saveMessage=''
let moduleRows=[]
let selectedHistory = null
let renderedArticleId=null, renderedArticleBody=null, renderedListCategory=null, savedArticleTop=null

// Render a restricted Markdown subset with DOM nodes; no HTML injection, scripts, images or external links.
function inline(target,value) {
  const re=/(\*\*[^*\n]+\*\*|`[^`\n]+`)/g
  let from=0
  for(const m of value.matchAll(re)){
    target.append(document.createTextNode(value.slice(from,m.index)))
    target.append(m[0].startsWith('**')?node('strong',m[0].slice(2,-2)):node('code',m[0].slice(1,-1)))
    from=m.index+m[0].length
  }
  target.append(document.createTextNode(value.slice(from)))
}
function renderMarkdown(target,body) {
  target.replaceChildren()
  const lines=String(body??'').replace(/\r\n?/g,'\n').split('\n')
  const cells=line=>line.trim().replace(/^\|/,'').replace(/\|$/,'').split('|').map(x=>x.trim())
  let i=0
  while(i<lines.length){
    const line=lines[i], t=line.trim()
    if(!t){i++;continue}
    if(t.startsWith('```')){
      const code=[];i++;while(i<lines.length&&!lines[i].trim().startsWith('```'))code.push(lines[i++])
      if(i<lines.length)i++
      target.append(node('pre',code.join('\n')));continue
    }
    if(/^#{1,6}\s+/.test(t)){const h=node('h'+Math.min(4,Math.max(2,t.match(/^#+/)[0].length+1)));inline(h,t.replace(/^#+\s+/,''));target.append(h);i++;continue}
    if(/^([-*_])\1{2,}$/.test(t)){target.append(node('hr'));i++;continue}
    if(t.includes('|')&&i+1<lines.length&&lines[i+1].includes('|')&&cells(lines[i+1]).every(x=>/^:?-{3,}:?$/.test(x))){
      const wrap=node('div');wrap.className='table-wrap';const table=node('table'), head=node('thead'), tr=node('tr')
      for(const value of cells(t)){const th=node('th');th.scope='col';inline(th,value);tr.append(th)}head.append(tr);table.append(head);i+=2
      const tbody=node('tbody');while(i<lines.length&&lines[i].trim()&&lines[i].includes('|')){const row=node('tr');for(const value of cells(lines[i++])){const td=node('td');inline(td,value);row.append(td)}tbody.append(row)}
      table.append(tbody);wrap.append(table);target.append(wrap);continue
    }
    const listType = /^[-*+]\s+/.test(t)?'ul':/^\d+\.\s+/.test(t)?'ol':null
    if(listType){const list=node(listType), pattern=listType==='ul'?/^[-*+]\s+/:/^\d+\.\s+/;if(listType==='ol')list.start=Number(t.match(/^\d+/)[0]);while(i<lines.length&&pattern.test(lines[i].trim())){const li=node('li');inline(li,lines[i++].trim().replace(pattern,''));list.append(li)}target.append(list);continue}
    const p=node(t.startsWith('> ')?'blockquote':'p');inline(p,t.startsWith('> ')?t.slice(2):line);target.append(p);i++
  }
}
function clearHistory(){
  const wasOpen=!$('history-panel').hidden
  historySeq++;selectedHistory=null;visible('history-panel',false);$('history-list').replaceChildren();$('history-detail').replaceChildren();$('history-message').textContent=''
  if(wasOpen&&savedArticleTop!==null&&!$('article').hidden){$('article-body').scrollTop=savedArticleTop;savedArticleTop=null}
}
function clearDraft(){draft=null; $('editor').reset();$('editor-scroll').scrollTop=0;$('edit-body').value='';$('edit-title').value='';$('preview-panel').replaceChildren();visible('editor',false);visible('preview-panel',false)}
function clearAccess(message){
  epoch++; userId=null;role=null;rows=[];category=null;selected=null;initialized=false;loading=false;saving=false;saveMessage=''
  renderedArticleId=null;renderedArticleBody=null;renderedListCategory=null;savedArticleTop=null;clearDraft();clearHistory();for(const el of $('editor').querySelectorAll('input,select,textarea,button'))el.disabled=false;for(const el of $('categories').querySelectorAll('button'))el.disabled=false;$('add').disabled=false;$('inactive').disabled=false;$('search').disabled=false;$('list').replaceChildren();$('article-title').textContent='';$('article-meta').textContent='';$('article-updated').textContent='';$('article-body').replaceChildren();$('search').value='';$('inactive').checked=false
  visible('workspace',false);visible('role',false);visible('refresh',false);visible('unavailable',true);msg(message,true)
}
function parseRows(data){
  if(data?.user_role==='SYSTEM_ADMIN')data={...data,user_role:'ADMIN'}
  if(!data||!roles.includes(data.user_role)||data.can_edit!==(data.user_role==='ADMIN')||!Array.isArray(data.rows))throw new Error('조회 응답 형식 오류')
  const admin=data.user_role==='ADMIN'
  for(const r of data.rows){
    if(!validId(r.id)||!Object.hasOwn(labels,r.category)||typeof r.title!=='string'||typeof r.body!=='string'||!Number.isInteger(r.version_no)||!['Y','N'].includes(r.active_yn)||typeof r.is_notice!=='boolean'||(r.is_notice&&r.category!=='NOTICE')||(!admin&&(r.category==='DESIGN'||r.active_yn!=='Y')))throw new Error('조회 응답 권한 또는 형식 오류')
  }
  return data
}
async function rpc(name,args){const {data,error}=await client.rpc(name,args);if(error)throw error;return data}
const activeRow = () => rows.find(r=>Number(r.id)===selected)
const filteredRows = () => {const q=$('search').value.trim().toLocaleLowerCase('ko');return rows.filter(r=>(category==='ADMIN'?r.audience_type==='SYSTEM_ADMIN':r.audience_type!=='SYSTEM_ADMIN'&&r.category===category) && (r.active_yn==='Y'||(role==='ADMIN'&&$('inactive').checked)) && (!q||[r.title,r.body].some(v=>v.toLocaleLowerCase('ko').includes(q))))}
function setCategory(c){category=c;$('search').value='';selected=null}
function renderList(){
  for(const button of $('categories').querySelectorAll('button')){
    button.hidden=button.dataset.category==='DESIGN'&&role!=='ADMIN'
    button.setAttribute('aria-current',String(button.dataset.category===category))
  }
  $('role').textContent='SYSTEM ADMIN';visible('role',true);visible('add',role==='ADMIN');visible('inactive-wrap',role==='ADMIN')
  const list=filteredRows(),listEl=$('list'),sameCategory=renderedListCategory===category,previousTop=sameCategory?listEl.scrollTop:0
  renderedListCategory=category
  $('count').textContent=list.length+'개 항목';listEl.replaceChildren()
  if(!list.length){const li=node('li','조회할 항목이 없습니다.');li.className='empty-list';$('list').append(li)}
  for(const row of list){
    const li=node('li'),button=node('button',row.title);button.type='button';button.setAttribute('aria-current',String(Number(row.id)===selected));button.disabled=saving
    const notes=[row.active_yn==='N'?'미사용':'',row.is_notice?'Dashboard NOTICE':''].filter(Boolean)
    if(notes.length){const span=node('span',notes.join(' · '));span.className='list-note';button.append(span)}
    button.addEventListener('click',()=>{if(saving||!leaveDraft())return;selected=Number(row.id);clearHistory();renderList();renderDetail()});li.append(button);$('list').append(li)
  }
  listEl.scrollTop=previousTop
  if(!sameCategory){
    const current=listEl.querySelector('button[aria-current="true"]')
    if(current){
      const itemBounds=current.getBoundingClientRect(),listBounds=listEl.getBoundingClientRect()
      if(itemBounds.bottom>listBounds.bottom||itemBounds.top<listBounds.top)listEl.scrollTop+=itemBounds.top-listBounds.top
    }
  }
}
function renderDetail(){
  if(draft){visible('editor',true);visible('empty',false);visible('article',false);return}
  visible('editor',false)
  const row=activeRow()
  if(!row){visible('article',false);visible('empty',true);$('article-body').replaceChildren();renderedArticleId=null;renderedArticleBody=null;savedArticleTop=null;clearHistory();return}
  visible('article',true);visible('empty',false);visible('admin-tools',role==='ADMIN')
  $('article-title').textContent=row.title
  $('article-meta').textContent=[labels[row.category],row.is_notice?'Dashboard NOTICE':'',row.active_yn==='N'?'미사용':''].filter(Boolean).join(' · ')
  $('article-updated').textContent=role==='ADMIN'?['V'+row.version_no,fmt(row.updated_at),row.change_reason].filter(Boolean).join(' · '):'최근 변경 '+fmt(row.updated_at)
  const articleBody=$('article-body')
  if(renderedArticleId!==Number(row.id))savedArticleTop=null
  if(renderedArticleId!==Number(row.id)||renderedArticleBody!==row.body){
    const previousTop=renderedArticleId===Number(row.id)?(savedArticleTop??articleBody.scrollTop):0
    renderMarkdown(articleBody,row.body)
    articleBody.scrollTop=previousTop
    renderedArticleId=Number(row.id);renderedArticleBody=row.body
  }
  if(savedArticleTop!==null&&$('history-panel').hidden){articleBody.scrollTop=savedArticleTop;savedArticleTop=null}
}
function ensureSelection(){
  const list=filteredRows()
  if(!draft&&!list.some(r=>Number(r.id)===selected)){selected=list.length?Number(list[0].id):null;clearHistory()}
}
async function refresh({manual=false,afterSave=false}={}){
  if(!client||loading||saving&&!afterSave)return
  loading=true;const token=++epoch
  if(manual||!initialized)msg('조회 중...')
  if(manual)$('refresh').disabled=true
  try{
    const {data,error}=await client.auth.getUser()
    if(token!==epoch)return
    if(error||!data?.user){clearAccess('로그인이 필요합니다. 시스템관리에서 로그인하십시오.');return}
    const uid=data.user.id
    let result=parseRows(await rpc('rpc_operation_guide_query',{p_scope:'STANDARD',p_category:null,p_guide_id:null,p_notice_only:false,p_include_inactive:false}))
    if(token!==epoch)return
    if(result.user_role==='ADMIN'){
      result=parseRows(await rpc('rpc_operation_guide_query',{p_scope:'STANDARD',p_category:null,p_guide_id:null,p_notice_only:false,p_include_inactive:true}))
      if(token!==epoch)return
      if(result.user_role!=='ADMIN')throw new Error('관리자 권한이 변경되었습니다.')
    }
    const modules=await rpc('rpc_admin_module_query',{});if(token!==epoch)return;moduleRows=Array.isArray(modules)?modules:[];
    const newIdentity=userId!==uid || role!==result.user_role
    const oldVersion=activeRow()?.version_no
    if(newIdentity){clearDraft();clearHistory();$('search').value='';$('inactive').checked=false;selected=null;category=null}
    userId=uid;role=result.user_role;rows=result.rows
    const first=!initialized
    initialized=true
    if(!category||category==='DESIGN'&&role!=='ADMIN')category=role==='ADMIN'?'DESIGN':'USAGE'
    if(first&&urlGuide!==null){
      category='USAGE'
      const match=/^usage-[a-z0-9-]+$/.test(urlGuide)
        ? rows.find(r=>r.guide_code===urlGuide&&r.category==='USAGE'&&r.active_yn==='Y')
        : null
      if(match)selected=Number(match.id)
      else saveMessage='해당 사용설명서가 등록되어 있지 않거나 미사용 상태입니다. 목록에서 확인하십시오.'
    }else if(first&&urlNotice!==null){
      category='NOTICE'
      if(validId(urlNotice)){
        const match=rows.find(r=>Number(r.id)===Number(urlNotice)&&r.category==='NOTICE'&&r.active_yn==='Y'&&r.is_notice)
        if(match)selected=Number(match.id)
        else saveMessage='해당 NOTICE가 더 이상 상시 표시 대상이 아닙니다.'
      }
    }
    if(!draft&&oldVersion!==activeRow()?.version_no)clearHistory()
    ensureSelection();visible('workspace',true);visible('refresh',true);visible('unavailable',false)
    renderList();renderDetail()
    if(saveMessage||manual||first||afterSave){msg(saveMessage);saveMessage=''}
  }catch(e){if(token===epoch)clearAccess('운영가이드 조회 권한 또는 연결을 확인할 수 없습니다. 다시 확인하십시오.')}
  finally{if(token===epoch)loading=false;$('refresh').disabled=false}
}
function formValue(){
  return {audience_type:$('edit-audience').value,module_code:$('edit-module').value||null,change_reason:$('edit-reason').value.trim(),category:$('edit-category').value,title:$('edit-title').value.trim(),body:$('edit-body').value,sort_order:Number($('edit-order').value),is_notice:$('edit-category').value==='NOTICE'&&$('edit-pin').checked,active_yn:$('edit-active').value}
}
function dirty(){return draft!==null&&JSON.stringify(formValue())!==draft.original}
function leaveDraft(){if(saving)return false;if(dirty()&&!confirm('저장하지 않은 변경사항을 취소하시겠습니까?'))return false;clearDraft();return true}
function pinState(){if($('edit-category').value==='DESIGN'&&$('edit-audience').value==='ALL_USERS')$('edit-audience').value='COMPANY_ADMIN';const on=$('edit-category').value==='NOTICE'&&$('edit-audience').value!=='SYSTEM_ADMIN';visible('pin-wrap',on);if(!on)$('edit-pin').checked=false}
function openEditor(row){
  if(role!=='ADMIN'||saving||!leaveDraft())return
  clearHistory();savedArticleTop=$('article-body').scrollTop;const values=row??{category:category==='ADMIN'?'USAGE':category,audience_type:category==='ADMIN'?'SYSTEM_ADMIN':category==='DESIGN'?'COMPANY_ADMIN':'ALL_USERS',title:'',body:'',sort_order:100,active_yn:'Y',is_notice:false}
  $('edit-audience').value=values.audience_type;$('edit-reason').value='';const m=$('edit-module');m.replaceChildren(new Option('공통',''));for(const x of moduleRows.filter(x=>x.active_yn==='Y'&&x.dev_status==='COMPLETED'))m.add(new Option(x.module_name,x.module_code));if(values.module_code&&![...m.options].some(o=>o.value===values.module_code))m.add(new Option(values.module_code,values.module_code));m.value=values.module_code||'';$('edit-category').value=values.category;$('edit-title').value=values.title;$('edit-body').value=values.body;$('edit-order').value=values.sort_order;$('edit-active').value=values.active_yn;$('edit-pin').checked=values.is_notice;pinState()
  draft={id:row?Number(row.id):null,version:row?.version_no??null,original:JSON.stringify(formValue())}
  $('editor-title').textContent=row?'가이드 수정':'가이드 신규 등록'
  $('editor-meta').textContent=row?'현재 Revision V'+row.version_no:''
  visible('preview-panel',false);renderDetail();$('editor-scroll').scrollTop=0;$('edit-title').focus({preventScroll:true})
}
function setSaving(on){saving=on;for(const el of $('editor').querySelectorAll('input,select,textarea,button'))el.disabled=on;$('add').disabled=on;$('inactive').disabled=on;$('search').disabled=on;for(const el of $('categories').querySelectorAll('button'))el.disabled=on;renderList()}
$('editor').addEventListener('submit',async e=>{
  e.preventDefault();if(!draft||role!=='ADMIN'||saving||loading)return
  const value=formValue()
  if(!value.title||!value.body.trim()||!Number.isInteger(value.sort_order)||value.sort_order<0||value.sort_order>9999||!$('edit-order').value){msg('제목, 내용 및 표시순서(0~9999)를 확인하십시오.',true);return}
  if(!confirm('운영가이드를 저장하시겠습니까?'))return
  const id=draft.id,version=draft.version,token=epoch
  setSaving(true);msg('저장 중...')
  try{
    const r=await rpc('rpc_operation_guide_save',{p_company_id:null,p_scope:'STANDARD',p_audience:value.audience_type,p_module_code:value.module_code,p_change_reason:value.change_reason,p_id:id,p_expected_version:version,p_category:value.category,p_title:value.title,p_body:value.body,p_sort_order:value.sort_order,p_is_notice:value.is_notice,p_active_yn:value.active_yn})
    if(token!==epoch)return
    if(!validId(r?.id)||typeof r.changed!=='boolean'||!Number.isInteger(r.version_no))throw new Error('저장 응답 형식 오류. 최신 가이드를 다시 확인하십시오.')
    if(Number(r.id)!==renderedArticleId)savedArticleTop=null;clearDraft();category=value.audience_type==='SYSTEM_ADMIN'?'ADMIN':value.category;selected=Number(r.id);$('search').value='';if(value.active_yn==='N')$('inactive').checked=true
    clearHistory();saveMessage=r.changed?'저장되었습니다. 변경이력 V'+r.version_no+'가 기록되었습니다.':'변경사항이 없습니다.'
    setSaving(false);await refresh({afterSave:true})
  }catch(error){
    if(token!==epoch)return
    if(error?.code==='42501'){clearAccess('저장 권한이 없습니다. 다시 로그인하거나 권한을 확인하십시오.');return}
    msg(error?.code==='40001'?'다른 사용자가 먼저 수정했습니다. 현재 입력내용을 확인한 뒤 취소하고 최신 내용을 다시 조회하십시오.':'저장 실패: '+(error?.message||'다시 시도하십시오.'),true)
  }finally{if(token===epoch)setSaving(false)}
})
async function showHistory(){
  const row=activeRow();if(!row||role!=='ADMIN'||draft||saving)return
  clearHistory();savedArticleTop=$('article-body').scrollTop;const token=++historySeq;const id=Number(row.id)
  visible('history-panel',true);$('history-message').textContent='변경이력 조회 중...';$('history-message').classList.remove('error')
  try{
    const history=(await rpc('rpc_operation_guide_history_query',{p_guide_id:id,p_company_id:null})).rows
    if(token!==historySeq||role!=='ADMIN'||selected!==id)return
    if(!Array.isArray(history)||history.some(h=>Number(h.guide_id)!==id||!Object.hasOwn(labels,h.category)||typeof h.title!=='string'||typeof h.body!=='string'))throw new Error('변경이력 응답 오류')
    $('history-message').textContent=history.length+'개 Revision'
    const view=(h,button)=>{selectedHistory=h.version_no;for(const b of $('history-list').querySelectorAll('button'))b.setAttribute('aria-current',String(b===button));const target=$('history-detail');target.replaceChildren();target.append(node('h3',h.title),node('p',[labels[h.category],'V'+h.version_no,h.is_notice?'NOTICE 표시':'',h.active_yn==='Y'?'사용':'미사용','표시순서 '+h.sort_order].filter(Boolean).join(' · ')));const body=node('div');renderMarkdown(body,h.body);target.append(body);if(h.version_no!==row.version_no&&row.can_edit){const restore=node('button','이 버전 복원');restore.type='button';restore.onclick=async()=>{if(saving||loading)return;const reason=prompt('복원 사유');if(!reason?.trim()||!confirm('새 VERSION으로 복원하시겠습니까?'))return;setSaving(true);try{await rpc('rpc_operation_guide_save',{p_company_id:null,p_scope:'STANDARD',p_audience:row.audience_type,p_category:row.category,p_title:row.title,p_body:row.body,p_change_reason:reason,p_id:row.id,p_expected_version:row.version_no,p_restore_version:h.version_no});category=h.audience_type==='SYSTEM_ADMIN'?'ADMIN':h.category;$('inactive').checked=true;$('search').value='';clearHistory();setSaving(false);await refresh({afterSave:true})}catch(e){msg(e.message,true)}finally{setSaving(false)}};target.append(restore)}target.scrollTop=0}
    for(const h of history){
      const b=node('button',['V'+h.version_no+(h.version_no===row.version_no?' (현재)':''),({INSERT:'등록',UPDATE:'수정'})[h.event_type]||h.event_type,fmt(h.changed_at),h.change_reason].filter(Boolean).join(' · '));b.type='button';b.addEventListener('click',()=>view(h,b));$('history-list').append(b)
      if(selectedHistory===null)view(h,b)
    }
  }catch(e){if(token===historySeq){if(e?.code==='42501'){clearAccess('변경이력 조회 권한이 변경되었습니다. 다시 확인하십시오.');return}$('history-message').textContent='변경이력 조회 실패. 다시 시도하십시오.';$('history-message').classList.add('error')}}
}
$('categories').addEventListener('click',e=>{const b=e.target.closest('button[data-category]');if(!b||saving||b.dataset.category==='DESIGN'&&role!=='ADMIN'||category===b.dataset.category||!leaveDraft())return;setCategory(b.dataset.category);clearHistory();ensureSelection();renderList();renderDetail()})
$('search').addEventListener('input',()=>{ensureSelection();renderList();renderDetail()})
$('inactive').addEventListener('change',()=>{ensureSelection();renderList();renderDetail()})
$('edit').addEventListener('click',()=>{const row=activeRow();if(row)openEditor(row)})
$('add').addEventListener('click',()=>openEditor(null))
$('edit-category').addEventListener('change',pinState);$('edit-audience').addEventListener('change',pinState)
$('preview').addEventListener('click',()=>{const panel=$('preview-panel');if(panel.hidden){renderMarkdown(panel,$('edit-body').value);panel.hidden=false;panel.scrollIntoView({block:'start'})}else{panel.hidden=true;panel.replaceChildren()}})
$('cancel').addEventListener('click',()=>{if(leaveDraft()){ensureSelection();renderList();renderDetail();msg('')}})
$('history').addEventListener('click',()=>void showHistory())
$('history-close').addEventListener('click',clearHistory)
$('refresh').addEventListener('click',()=>{if(loading||!leaveDraft())return;clearHistory();ensureSelection();renderList();renderDetail();void refresh({manual:true})})
$('retry').addEventListener('click',()=>void refresh({manual:true}))
$('close').addEventListener('click',()=>{if(!leaveDraft())return;window.close();if(!window.closed)location.href='./index.html'})
window.addEventListener('beforeunload',e=>{if(dirty()||saving){e.preventDefault();e.returnValue=''}})
window.addEventListener('focus',()=>void refresh())
document.addEventListener('visibilitychange',()=>{if(!document.hidden)void refresh()})
setInterval(()=>{if(!document.hidden)void refresh()},30000)
try{
  client=createClient(SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY,{auth:{storageKey:'next-erp-system-admin',persistSession:true,autoRefreshToken:true,detectSessionInUrl:false}})
  client.auth.onAuthStateChange(event=>{if(event==='SIGNED_OUT')clearAccess('로그아웃되었습니다. 시스템관리에서 로그인하십시오.');else if(event==='SIGNED_IN'||event==='USER_UPDATED')setTimeout(()=>void refresh(),0)})
  void refresh()
}catch(e){clearAccess('Supabase 연결 설정을 확인하십시오.')}
