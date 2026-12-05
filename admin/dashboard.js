'use strict';
const $=id=>document.getElementById(id);
let published=[],drafts={},current=null,base=null,ci=-1,dirty=false,busy=false;
const fields=['title','author','description','cover','status'];
const clone=x=>JSON.parse(JSON.stringify(x));
const today=()=>new Date().toLocaleDateString('sv-SE');
function message(s,error=false){$('notice').textContent=s;$('notice').classList.toggle('error',error)}
async function api(path,body){const r=await fetch('/api/'+path,body===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const data=await r.json();if(!r.ok)throw Error(data.error||'Lỗi kết nối');return data}
function lock(v){busy=v;for(const id of ['newStory','reload','save','publish','discard','deleteStory','newChapter','deleteChapter','preview','clearCover'])$(id).disabled=v;for(const el of $('storyList').querySelectorAll('button'))el.disabled=v}
function mark(){dirty=true;$('draftStatus').textContent='Có thay đổi chưa lưu'}
function flush(){if(!current)return;for(const k of fields)current[k]=$(k).value;current.genres=$('genres').value.split(',').map(x=>x.trim()).filter(Boolean);current.demo=$('demo').checked;const c=current.chapters[ci];if(c){c.number=Number($('number').value);c.title=$('chapterTitle').value;c.date=$('date').value;c.content=$('content').value;c.publish=$('publishChapter').checked}}
function canLeave(){return !dirty||confirm('Có thay đổi chưa lưu. Rời bản đang soạn?')}
function list(){const el=$('storyList');el.replaceChildren();const ids=[...new Set([...Object.keys(drafts),...published.map(s=>s.id)])];for(const id of ids){const s=drafts[id]?.story||published.find(x=>x.id===id);const b=document.createElement('button');b.textContent=(s.title||'Chưa đặt tên')+(drafts[id]?' · Bản nháp':' · Công khai');b.classList.toggle('active',current?.id===id);b.disabled=busy;b.onclick=()=>{if(!busy&&canLeave())openStory(id)};el.append(b)}}
function openStory(id){const d=drafts[id];const s=published.find(x=>x.id===id);base=clone(d?d.base:s||null);current=d?clone(d.story):{...clone(s),pendingCover:'',chapters:(s.chapters||[]).map(c=>({...c,publish:true}))};ci=current.chapters.length?0:-1;dirty=false;paint();list()}
function paint(){if(!current)return;$('workspace').hidden=false;$('deleteStory').hidden=!base;$('storyHeading').textContent=current.title||'Truyện mới';for(const k of fields)$(k).value=current[k]|| (k==='status'?'ongoing':'');$('genres').value=(current.genres||[]).join(', ');$('demo').checked=!!current.demo;$('coverFile').value='';coverPreview();chapterOptions();showChapter();$('draftStatus').textContent=dirty?'Có thay đổi chưa lưu':drafts[current.id]?'Đã lưu bản nháp cục bộ':'Bản công khai'}
function coverPreview(){const img=$('coverPreview');img.hidden=!current.pendingCover;if(current.pendingCover)img.src=current.pendingCover;else img.removeAttribute('src')}
function chapterOptions(){const select=$('chapterList');select.replaceChildren();current.chapters.forEach((c,i)=>{const o=document.createElement('option');o.value=i;o.textContent='Chương '+c.number+' · '+(c.title||'Chưa đặt tên')+(c.publish?' · Công khai khi xuất bản':' · Riêng tư');select.append(o)});select.selectedIndex=ci}
function showChapter(){const c=current.chapters[ci];$('chapterEditor').hidden=!c;$('previewPaper').hidden=true;if(!c)return;$('number').value=c.number;$('chapterTitle').value=c.title;$('date').value=c.date;$('content').value=c.content;$('publishChapter').checked=c.publish}
async function refresh(){lock(true);try{const state=await api('state');published=state.stories;drafts=state.drafts;$('identity').textContent='GitHub: '+state.user+' · Phiên cục bộ';message('Đã tải kho truyện. Bản nháp chỉ lưu trên máy.');if(current&&(drafts[current.id]||published.some(s=>s.id===current.id)))openStory(current.id);else if(Object.keys(drafts).length||published.length)openStory(Object.keys(drafts)[0]||published[0].id);else{$('workspace').hidden=true;current=null;list()}}catch(e){message(e.message,true)}finally{lock(false)}}
$('reload').onclick=()=>{if(canLeave())refresh()};
$('newStory').onclick=()=>{if(!canLeave())return;base=null;current={id:'truyen-'+crypto.randomUUID(),title:'',author:'',description:'',genres:[],status:'ongoing',cover:'',pendingCover:'',demo:false,chapters:[]};ci=-1;dirty=true;paint();list();$('title').focus()};
$('chapterList').onchange=()=>{flush();ci=Number($('chapterList').value);showChapter()};
$('newChapter').onclick=()=>{flush();current.chapters.push({number:Math.max(0,...current.chapters.map(c=>c.number||0))+1,title:'',date:today(),content:'',publish:false});ci=current.chapters.length-1;mark();chapterOptions();showChapter()};
$('deleteChapter').onclick=()=>{if(!confirm('Xóa chương khỏi bản đang soạn? Chưa thay đổi website.'))return;flush();current.chapters.splice(ci,1);ci=current.chapters.length?Math.min(ci,current.chapters.length-1):-1;mark();chapterOptions();showChapter()};
for(const id of [...fields,'genres','demo','number','chapterTitle','date','content','publishChapter'])$(id).addEventListener('input',mark);
$('coverFile').onchange=async()=>{const f=$('coverFile').files[0];if(!f)return;if(!['image/png','image/jpeg','image/webp'].includes(f.type)||f.size>2*1024*1024){message('Ảnh cần là PNG/JPEG/WebP, không quá 2 MB.',true);return}const chosen=current.id;const r=new FileReader();r.onload=()=>{if(current?.id===chosen){current.pendingCover=r.result;coverPreview();mark()}};r.readAsDataURL(f)};
$('clearCover').onclick=()=>{current.pendingCover='';$('coverFile').value='';coverPreview();mark()};
$('preview').onclick=()=>{flush();const c=current.chapters[ci];$('previewPaper').textContent='Chương '+c.number+' · '+c.title+'\n\n'+c.content;$('previewPaper').hidden=false};
$('save').onclick=async()=>{flush();lock(true);try{const d=await api('save',{story:current,base});drafts[current.id]=d;current=clone(d.story);base=clone(d.base);dirty=false;paint();list();message('Đã lưu bản nháp trên máy. Website không thay đổi.')}catch(e){message(e.message,true)}finally{lock(false)}};
$('discard').onclick=async()=>{if(!confirm('Bỏ bản nháp cục bộ? Bản công khai không thay đổi.'))return;lock(true);try{await api('discard',{id:current.id});delete drafts[current.id];const s=published.find(x=>x.id===current.id);dirty=false;if(s)openStory(s.id);else{current=null;base=null;$('workspace').hidden=true;list()}message('Đã bỏ bản nháp cục bộ.')}catch(e){message(e.message,true)}finally{lock(false)}};
$('publish').onclick=async()=>{flush();const nums=new Set(current.chapters.filter(c=>c.publish).map(c=>c.number));const removed=(base?.chapters||[]).filter(c=>!nums.has(c.number));if(removed.length&&!confirm('Các chương sau sẽ bị gỡ khỏi bản công khai: '+removed.map(c=>c.number).join(', ')+'. Đồng ý?'))return;if(!confirm('Xuất bản truyện "'+current.title+'" với '+nums.size+' chương đã chọn lên GitHub công khai?'))return;lock(true);try{const r=await api('publish',{story:current,base,allowRemove:removed.length>0});current=r.story;base=r.base;drafts[current.id]={story:clone(current),base:clone(base)};published=[base,...published.filter(s=>s.id!==base.id)];dirty=false;paint();list();message('GitHub đã nhận commit '+r.commit.oid+'. Kiểm tra Actions để xác nhận Pages triển khai.'+(r.warning?'\n'+r.warning:''))}catch(e){message(e.message+' Bản nháp có thể đã được lưu; kiểm tra GitHub nếu kết quả commit không rõ.',true)}finally{lock(false)}};
$('deleteStory').onclick=async()=>{
  if(busy||!current||!base)return;
  flush();
  if(!confirm('Gỡ toàn bộ truyện "'+base.title+'" và các chương khỏi website? Bản nháp sẽ được giữ trên máy. Nội dung từng công khai vẫn có thể nằm trong lịch sử GitHub.'))return;
  if(prompt('Nhập XÓA để xác nhận gỡ truyện công khai.')!=='XÓA')return;
  lock(true);
  const id=current.id;
  try{
    const r=await api('delete-story',{id,confirmId:id,story:current,base});
    published=published.filter(s=>s.id!==id);
    current=r.story;base=null;drafts[id]={story:clone(current),base:null};dirty=false;paint();list();
    message('Đã gỡ truyện khỏi kho công khai. Bản nháp vẫn ở máy. Commit '+r.commit.oid+'. Kiểm tra Actions để xác nhận triển khai.'+(r.warning?'\n'+r.warning:''));
  }catch(e){message(e.message+' Kiểm tra GitHub trước khi thao tác lại.',true)}
  finally{lock(false)}
};
addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue=''}});
refresh();
