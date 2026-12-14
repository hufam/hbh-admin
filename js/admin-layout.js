// ADMIN-only viewport fitting; COMMON pagination default remains unchanged.
import {QUERY_PAGE_SIZE} from '../common_v2/config/pagination-standard.js';
export const MAX_PAGE_SIZE=QUERY_PAGE_SIZE;
export function paginateAdmin(records,requestedPage=1,pageSize=MAX_PAGE_SIZE){
 const size=Math.max(1,Math.min(MAX_PAGE_SIZE,Math.floor(pageSize)||MAX_PAGE_SIZE));
 const pages=Math.max(1,Math.ceil(records.length/size));
 const pageNumber=Math.max(1,Math.min(pages,requestedPage));
 return {records:records.slice((pageNumber-1)*size,pageNumber*size),pageNumber,pages};
}
export function fitAdminPageSize(app){
 // Only the paginated primary LIST participates. Long detail and recovery lists remain scrollable.
 const card=app.querySelector('.cv2-pagination')?.closest('.cv2-card');
 const items=[...(card?.querySelectorAll('.cv2-table tbody tr')??[])].filter(tr=>!tr.querySelector('.cv2-empty')&&tr.getBoundingClientRect().height>0);
 if(!items.length)return null;
 const heights=items.map(tr=>tr.getBoundingClientRect().height);
 const fixed=app.getBoundingClientRect().bottom+window.scrollY-heights.reduce((a,b)=>a+b,0);
 const available=document.documentElement.clientHeight-fixed-8;
 return Math.max(1,Math.min(MAX_PAGE_SIZE,Math.floor(available/Math.max(1,...heights))));
}
