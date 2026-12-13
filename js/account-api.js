// V2 Edge Function response handling, shared by admin and account owner.
export async function invokeAccount(client, body) {
 const {data,error}=await client.functions.invoke('admin-user-create',{body});
 if(error){
  let payload=null;
  try{if(typeof error.context?.json==='function')payload=await error.context.json();}catch{}
  const failure=new Error(typeof payload?.error==='string'?payload.error:'계정 요청 실패 또는 처리 결과 불명. 연결 상태를 다시 조회하십시오.');
  failure.code=payload?.code||'REQUEST_FAILED';throw failure;
 }
 if(data?.ok!==true)throw Error(typeof data?.error==='string'?data.error:'계정 처리 결과를 확인하십시오.');
 return data;
}
