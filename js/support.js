// Maintenance administration. All authorization and lifecycle checks are enforced by DB RPCs.
import {action, list, panel, form, notice, executionCell} from '../common_v2/assemblies/components.js';
import {MAX_PAGE_SIZE,paginateAdmin} from './admin-layout.js?v=20261214-viewport1';
import {esc} from '../common_v2/atoms/interactive.js';

export const states = Object.freeze({PENDING:'승인대기',APPROVED:'승인완료',ACTIVE:'진행중',REJECTED:'거절',CANCELLED:'취소',REVOKED:'권한회수',EXPIRED:'기간만료',CLOSED:'종료'});
const modeLabel = m => ({READ:'조회',WRITE:'업무 수정'})[m] || '—';
const col = (key,label) => ({key,label});
const date = value => value ? new Date(value).toLocaleString('ko-KR',{timeZone:'Asia/Seoul',hour12:false}) : '—';
export const openState = status => ['PENDING','APPROVED','ACTIVE'].includes(status);
export function statusOf(r,now=Date.now()) {
  return ['APPROVED','ACTIVE'].includes(r.status) && r.expires_at && Date.parse(r.expires_at)<=now ? 'EXPIRED' : r.status;
}
export function canCreate(company,rows) {return company?.active_yn==='Y' && !rows.some(r=>openState(statusOf(r)));}
export function canEnter(r) {const s=statusOf(r);return ['READ','WRITE'].includes(r.approved_mode)&&!!r.expires_at&&Date.parse(r.expires_at)>Date.now()&&(s==='APPROVED'||(s==='ACTIVE'&&r.effective_mode===r.approved_mode));}
export function validPurpose(draft) {const n=[...(draft.support_purpose||'').trim()].length;return n>=1&&n<=2000&&['READ','WRITE'].includes(draft.support_mode);}
export function validEnd(draft,r) {const n=[...(draft.support_note||'').trim()].length;return !!r&&openState(statusOf(r))&&n<=4000&&(statusOf(r)!=='ACTIVE'||n>0);}
const textArea=(key,label,value,max,required=false)=>`<label class="cv2-field" style="display:block;margin:10px 0"><span>${esc(label)}${required?' *':''}</span><textarea data-key="${esc(key)}" rows="4" maxlength="${max}" style="display:block;width:100%;max-width:760px;box-sizing:border-box;resize:vertical;padding:8px;margin-top:6px;font:inherit;border:1px solid #bdc9d6;border-radius:5px">${esc(value)}</textarea></label>`;
const info=(pairs)=>`<dl class="support-info">${pairs.map(([k,v])=>`<div class="support-info-item${['목적','처리결과','요청번호'].includes(k)?' support-info-wide':''}"><dt>${esc(k)}</dt><dd>${esc(v??'—')}</dd></div>`).join('')}</dl>`;
const summary=pairs=>`<div class="support-kpis">${pairs.map(([k,v])=>`<div class="support-kpi"><span>${esc(k)}</span><strong>${esc(v)}</strong></div>`).join('')}</div>`;
const modeText=m=>`<span class="${m==='WRITE'?'support-write':'support-mode'}">${esc(modeLabel(m))}</span>`;
const stateText=s=>`<span class="support-state ${s==='PENDING'?'support-pending':['APPROVED','ACTIVE'].includes(s)?'support-active':'support-ended'}">${esc(states[s]||s)}</span>`;
const detail=(r)=>info([['회사',`${r.company_code} / ${r.company_name}`],['요청번호',r.request_id],['요청자',r.requester_name||r.requester_id],['요청일시',date(r.requested_at)],['목적',r.purpose],['요청권한',modeLabel(r.requested_mode)],['상태',states[statusOf(r)]||statusOf(r)],['승인권한',modeLabel(r.approved_mode)],['승인일시',date(r.decided_at)],['허용 만료일시',date(r.expires_at)],['시작일시',date(r.started_at)],['종료일시',date(statusOf(r)==='EXPIRED'?r.expires_at:r.ended_at)],['처리결과',r.result_note||'—']]);
export function supportScreen({company,rows,view,selected,draft,logs,more,pageNumber,pageSize=MAX_PAGE_SIZE}) {
  const r=rows.find(x=>x.request_id===selected);
  const normalized=rows.map(x=>({...x,status:statusOf(x)}));
  const count=s=>normalized.filter(x=>x.status===s).length;
  if(view==='create') return [panel({title:'유지보수 요청등록',tools:[action('등록취소','support:back'),action('요청등록','support:save',{variant:'primary',disabled:!validPurpose(draft)||!canCreate(company,rows)})],children:info([['대상 회사',`${company.company_code} / ${company.company_name}`]])+`<label class="cv2-field support-mode-field"><span>요청권한</span><select data-key="support_mode"><option value="READ" ${draft.support_mode==='READ'?'selected':''}>조회</option><option value="WRITE" ${draft.support_mode==='WRITE'?'selected':''}>업무 수정</option></select></label>`+textArea('support_purpose','유지보수 목적 (최대 2,000자)',draft.support_purpose,2000,true)+notice('회사 ADMIN 승인 후에만 접근할 수 있습니다. 수정 요청을 하더라도 회사 ADMIN이 조회 권한으로 제한할 수 있습니다.')})];
  if(view==='end'&&r) return [panel({title:statusOf(r)==='PENDING'?'요청 취소':'유지보수 종료',tools:[action('이전으로','support:back'),action('확정','support:end-save',{variant:'primary',disabled:!validEnd(draft,r)})],children:detail(r)+textArea('support_note',statusOf(r)==='ACTIVE'?'처리결과 (필수)':'처리 메모',draft.support_note,4000,statusOf(r)==='ACTIVE')+notice('종료 확정 후에는 해당 승인에 따른 ERP 접근권한이 회수됩니다.')})];
  if(view==='detail'&&r) return [panel({title:'유지보수 상세',tools:[action('목록으로','support:back'),...(canEnter(r)?[action(statusOf(r)==='ACTIVE'?'ERP 접속':'유지보수 시작','support:enter:'+r.request_id,{variant:'primary'})]:[]),...(openState(statusOf(r))?[action(statusOf(r)==='PENDING'?'요청 취소':'종료','support:end:'+r.request_id)]:[])],children:detail(r)+notice('승인기간 내에만 ERP 접속이 가능합니다. 종료하면 접근권한이 회수됩니다.') }),list({title:'작업이력',meta:logs.length+'건 조회',columns:[{...col('changed_at','작업일시'),render:v=>esc(date(v))},col('table_name','대상 TABLE'),col('operation','변경 유형'),{...col('row_key','대상 키'),render:v=>esc(JSON.stringify(v??{}))},col('actor_id','작업자')],records:logs,tools:more?[action('이전 이력 더 보기','support:more')]:[],empty:'기록된 업무 DATA 변경이 없습니다.'})];
  const p=paginateAdmin(normalized,pageNumber,pageSize);
  return [panel({title:'유지보수 현황',meta:'선택 회사 기준',children:summary([['승인대기',count('PENDING')+'건'],['승인완료',count('APPROVED')+'건'],['진행중',count('ACTIVE')+'건'],['종료 및 기타',normalized.length-count('PENDING')-count('APPROVED')-count('ACTIVE')+'건']]),tools:[action('요청등록','support:create',{variant:'primary',disabled:!canCreate(company,rows)})]}),list({title:'유지보수 요청 및 이력',meta:'전체 '+normalized.length+'건',columns:[{...col('requested_at','요청일시'),render:v=>esc(date(v))}, {...col('purpose','유지보수 목적'),remark:true}, {...col('requested_mode','요청권한'),render:v=>modeText(v)},{...col('approved_mode','승인권한'),render:v=>modeText(v)},{...col('status','상태'),render:v=>stateText(v)},{...col('expires_at','허용 만료일시'),render:v=>esc(date(v))}],records:p.records,pageNumber:p.pageNumber,pages:p.pages,extraColumns:[{label:'실행'}],extraCells:r=>[executionCell([action('상세','support:detail:'+r.request_id),...(canEnter(r)?[action(r.status==='ACTIVE'?'ERP 접속':'유지보수 시작','support:enter:'+r.request_id,{variant:'primary'})]:[]),...(openState(r.status)?[action(r.status==='PENDING'?'취소':'종료','support:end:'+r.request_id)]:[])])],empty:'등록된 유지보수 요청이 없습니다.'}),notice('승인된 요청만 시작할 수 있습니다. 유지보수 종료 또는 승인기간 만료 시 접근권한이 회수됩니다.')];
}
