import {createClient} from 'https://esm.sh/@supabase/supabase-js@2';
import {SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY} from './supabase-config.js';
import {invokeAccount} from './account-api.js';
// Dedicated in-memory owner session. Never use or replace the system admin session.
const client=createClient(SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY,{auth:{storageKey:'hbh-account-owner-approval',persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
const $=id=>document.getElementById(id);
const approval=new URLSearchParams(location.hash.slice(1)).get('approval');
history.replaceState(null,'',location.pathname+location.search);
const login=$('owner-login'),review=$('review'),button=$('login-button'),approve=$('approve'),decline=$('decline');
const msg=s=>{$('login-message').textContent=s;};
let busy=false;
const clearSession=async()=>{try{await client.auth.signOut({scope:'local'});}catch{}};
const valid=typeof approval==='string'&&approval.length<=4096&&/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(approval);
if(valid)login.hidden=false;else msg('유효한 승인 링크가 없습니다. 관리자에게 새 링크를 요청하십시오.');
login.onsubmit=async e=>{
 e.preventDefault();if(busy||!valid)return;busy=true;button.disabled=true;msg('');
 const password=$('owner-password').value;$('owner-password').value='';
 try{
  const {error}=await client.auth.signInWithPassword({email:$('owner-email').value.trim(),password});
  if(error)throw Error('업무계정 로그인 실패. 이메일과 비밀번호를 확인하십시오.');
  const data=await invokeAccount(client,{action:'inspect_link',approval});
  $('company-name').textContent=data.company_name;$('employee-name').textContent=data.emp_no+' / '+data.emp_name;$('role').textContent=data.user_role;$('expires').textContent=new Date(data.expires_at).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'});
  login.hidden=true;review.hidden=false;
 }catch(e){await clearSession();msg(e.message||'본인 확인 실패');}finally{busy=false;button.disabled=false;}
};
approve.onclick=async()=>{
 if(busy||review.hidden)return;busy=true;approve.disabled=true;decline.disabled=true;msg('');
 try{
  await invokeAccount(client,{action:'confirm_link',approval,consent:true});
  review.hidden=true;msg('회사 업무계정 연결이 완료되었습니다. 이 창을 닫고 회사 ERP로 접속하십시오.');await clearSession();
 }catch(e){review.hidden=true;msg((e.message||'계정 연결 실패')+' / 관리자에게 연결 상태 확인을 요청하십시오.');await clearSession();}finally{busy=false;}
};
decline.onclick=async()=>{if(busy)return;busy=true;review.hidden=true;await clearSession();msg('연결을 승인하지 않았습니다. 이 창을 닫으십시오.');};
