export const $ = s => document.querySelector(s);
export const pad = n => String(n).padStart(2,'0');
export const todayStr = (offset=0) => { const d=new Date(); d.setDate(d.getDate()+offset); return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate()); };
export const nowStamp = () => { const d=new Date(); return todayStr()+' '+pad(d.getHours())+':'+pad(d.getMinutes()); };
export const uid = () => Math.random().toString(36).slice(2,9);
export const esc = s => String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function toast(msg){ const t=$('#toast'); if(!t) return; t.textContent=msg; t.classList.add('show'); clearTimeout(t._t); t._t=setTimeout(()=>t.classList.remove('show'),2000); }

export function subjTagClass(subj){
  if(subj === '语文') return '';
  if(subj === '数学') return 'b';
  if(subj === '英语') return 'p';
  return 'gray';
}
