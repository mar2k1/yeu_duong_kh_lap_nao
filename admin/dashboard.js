'use strict';
const $=id=>document.getElementById(id);
let published=[],drafts={},current=null,base=null,ci=-1,dirty=false,busy=false,selection=[0,0];
const fields=['title','author','description','cover','status','theme'];
const clone=x=>JSON.parse(JSON.stringify(x));
const today=()=>new Date().toLocaleDateString('sv-SE');
function message(s,error=false){$('notice').textContent=s;$('notice').classList.toggle('error',error)}
async function api(path,body){const r=await fetch('/api/'+path,body===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const data=await r.json();if(!r.ok)throw Error(data.error||'Lỗi kết nối');return data}
function lock(v){busy=v;for(const el of document.querySelectorAll('#chapterEditor input,#chapterEditor textarea,#chapterEditor select,#chapterEditor button,#introEditor input,#introEditor textarea,#introEditor select,#introEditor button'))el.disabled=v;for(const id of ['newStory','reload','save','publish','discard','deleteStory','newChapter','deleteChapter','preview','clearCover'])$(id).disabled=v;for(const el of $('storyList').querySelectorAll('button'))el.disabled=v}
function mark(){dirty=true;$('draftStatus').textContent='Có thay đổi chưa lưu'}
function flush(){if(!current)return;for(const k of fields)current[k]=$(k).value;current.genres=$('genres').value.split(',').map(x=>x.trim()).filter(Boolean);current.demo=$('demo').checked;if(current.descriptionRich||$('introFont').value!=='serif'||Number($('introSize').value)!==20)activeIntro();const c=current.chapters[ci];if(c){c.number=Number($('number').value);c.title=$('chapterTitle').value;c.date=$('date').value;c.content=$('content').value;c.publish=$('publishChapter').checked;c.coinPrice=Number($('coinPrice').value);if(c.format==='rich-v1'||$('chapterFont').value!=='serif'||Number($('chapterSize').value)!==20){c.format='rich-v1';c.font=$('chapterFont').value;c.size=Number($('chapterSize').value);c.media=c.media||[]}}}
function canLeave(){return !dirty||confirm('Có thay đổi chưa lưu. Rời bản đang soạn?')}
function list(){const el=$('storyList');el.replaceChildren();const ids=[...new Set([...Object.keys(drafts),...published.map(s=>s.id)])];for(const id of ids){const s=drafts[id]?.story||published.find(x=>x.id===id);const b=document.createElement('button');b.textContent=(s.title||'Chưa đặt tên')+(drafts[id]?' · Bản nháp':' · Công khai');b.classList.toggle('active',current?.id===id);b.disabled=busy;b.onclick=()=>{if(!busy&&canLeave())openStory(id)};el.append(b)}}
function openStory(id){const d=drafts[id];const s=published.find(x=>x.id===id);base=clone(d?d.base:s||null);current=d?clone(d.story):{...clone(s),pendingCover:'',chapters:(s.chapters||[]).map(c=>({...c,publish:true}))};ci=current.chapters.length?0:-1;dirty=false;paint();list()}
function paint(){if(!current)return;$('workspace').hidden=false;$('deleteStory').hidden=!base;$('storyHeading').textContent=current.title||'Truyện mới';$('viewValue').value='';$('viewValue').disabled=!base;$('setViews').disabled=!base;for(const k of fields)$(k).value=current[k]|| (k==='status'?'ongoing':k==='theme'?'default':'');$('genres').value=(current.genres||[]).join(', ');$('demo').checked=!!current.demo;$('coverFile').value='';coverPreview();showIntro();chapterOptions();showChapter();$('draftStatus').textContent=dirty?'Có thay đổi chưa lưu':drafts[current.id]?'Đã lưu bản nháp cục bộ':'Bản công khai'}
function coverPreview(){const img=$('coverPreview');img.hidden=!current.pendingCover;if(current.pendingCover)img.src=current.pendingCover;else img.removeAttribute('src')}
function chapterOptions(){const select=$('chapterList');select.replaceChildren();current.chapters.forEach((c,i)=>{const o=document.createElement('option');o.value=i;o.textContent='Chương '+c.number+' · '+(c.title||'Chưa đặt tên')+(c.publish?' · Công khai khi xuất bản':' · Riêng tư');select.append(o)});select.selectedIndex=ci}
function showChapter(){const c=current.chapters[ci];$('chapterEditor').hidden=!c;$('previewPaper').hidden=true;if(!c)return;$('number').value=c.number;$('chapterTitle').value=c.title;$('date').value=c.date;$('content').value=c.content;$('publishChapter').checked=c.publish;$('coinPrice').value=c.coinPrice||0;$('chapterFont').value=c.font||'serif';$('chapterSize').value=String(c.size||20);$('chapterImage').value='';$('chapterVideo').value='';selection=[0,0];mediaList()}
async function refresh(){lock(true);try{const state=await api('state');published=state.stories;drafts=state.drafts;$('identity').textContent=state.user+' · Phiên cục bộ';message('Đã tải kho truyện. Bản nháp chỉ lưu trên máy.');if(current&&(drafts[current.id]||published.some(s=>s.id===current.id)))openStory(current.id);else if(Object.keys(drafts).length||published.length)openStory(Object.keys(drafts)[0]||published[0].id);else{$('workspace').hidden=true;current=null;list()}}catch(e){message(e.message,true)}finally{lock(false)}}
$('reload').onclick=()=>{if(canLeave())refresh()};
$('newStory').onclick=()=>{if(!canLeave())return;base=null;current={id:'truyen-'+crypto.randomUUID(),title:'',author:'',description:'',genres:[],status:'ongoing',cover:'',pendingCover:'',demo:false,chapters:[]};ci=-1;dirty=true;paint();list();$('title').focus()};
$('chapterList').onchange=()=>{flush();ci=Number($('chapterList').value);showChapter()};
$('newChapter').onclick=()=>{flush();current.chapters.push({number:Math.max(0,...current.chapters.map(c=>c.number||0))+1,title:'',date:today(),content:'',publish:false});ci=current.chapters.length-1;mark();chapterOptions();showChapter()};
$('deleteChapter').onclick=()=>{if(!confirm('Xóa chương khỏi bản đang soạn? Chưa thay đổi website.'))return;flush();current.chapters.splice(ci,1);ci=current.chapters.length?Math.min(ci,current.chapters.length-1):-1;mark();chapterOptions();showChapter()};
for(const id of [...fields,'genres','demo','number','chapterTitle','date','content','publishChapter','coinPrice'])$(id).addEventListener('input',mark);
$('coverFile').onchange=async()=>{const f=$('coverFile').files[0];if(!f)return;if(!['image/png','image/jpeg','image/webp'].includes(f.type)||f.size>2*1024*1024){message('Ảnh cần là PNG/JPEG/WebP, không quá 2 MB.',true);return}const chosen=current.id;const r=new FileReader();r.onload=()=>{if(current?.id===chosen){current.pendingCover=r.result;coverPreview();mark()}};r.readAsDataURL(f)};
$('clearCover').onclick=()=>{current.pendingCover='';$('coverFile').value='';coverPreview();mark()};
$('preview').onclick=()=>{flush();const c=current.chapters[ci];window.YDChapter.render($('previewPaper'),c,{local:true,base:'/'});$('previewPaper').hidden=false};
function activeRich(){const c=current?.chapters[ci];if(!c)return null;c.format='rich-v1';c.font=$('chapterFont').value;c.size=Number($('chapterSize').value);c.media=c.media||[];return c}
function remember(){const t=$('content');selection=[t.selectionStart,t.selectionEnd]}
for(const event of ['select','click','keyup','input','blur'])$('content').addEventListener(event,remember);
function insertMarkup(open,close=''){
  if(busy||!activeRich())return;
  const t=$('content'),a=Math.min(selection[0],t.value.length),b=Math.min(selection[1],t.value.length),chosen=t.value.slice(a,b);
  t.setRangeText(open+chosen+close,a,b,'end');t.focus();
  t.setSelectionRange(a+open.length,a+open.length+chosen.length);remember();mark()
}
for(const b of $('formatToolbar').querySelectorAll('[data-format]'))b.onclick=()=>insertMarkup('['+b.dataset.format+']','[/'+b.dataset.format+']');
$('selectionFont').onchange=()=>{const v=$('selectionFont').value;if(v)insertMarkup('[font='+v+']','[/font]');$('selectionFont').value=''};
$('selectionSize').onchange=()=>{const v=$('selectionSize').value;if(v)insertMarkup('[size='+v+']','[/size]');$('selectionSize').value=''};
for(const id of ['chapterFont','chapterSize'])$(id).onchange=()=>{activeRich();mark()};
function mediaList(){
  const root=$('chapterMediaList');root.replaceChildren();
  for(const m of current?.chapters[ci]?.media||[]){
    const row=document.createElement('div');row.className='media-row';
    const name=document.createElement('span');name.textContent=(m.kind==='video'?'Video':'Ảnh')+' · '+(m.alt||m.id.slice(0,12))+(m.pending?' · Tệp cục bộ':' · Đã tải lên');row.append(name);
    const caption=document.createElement('button');caption.type='button';caption.textContent='Chú thích';caption.onclick=()=>{if(busy)return;const v=prompt('Chú thích ảnh/video',m.alt||'');if(v!==null){m.alt=v.slice(0,500);mark();mediaList()}};row.append(caption);
    const insert=document.createElement('button');insert.type='button';insert.textContent='Chèn lại';insert.onclick=()=>insertMarkup('\n[[media:'+m.id+']]\n');row.append(insert);
    const remove=document.createElement('button');remove.type='button';remove.className='danger';remove.textContent='Bỏ tệp';remove.onclick=()=>{if(busy||!confirm('Bỏ tệp và mọi vị trí chèn của tệp này trong chương?'))return;const c=current.chapters[ci];c.media=c.media.filter(x=>x.id!==m.id);$('content').value=$('content').value.split('[[media:'+m.id+']]').join('');remember();mark();mediaList()};row.append(remove);root.append(row)
  }
}
async function attach(input,kind){
  const f=input.files[0];input.value='';if(!f||busy)return;
  const types=kind==='image'?['image/png','image/jpeg','image/webp']:['video/mp4','video/webm'];
  const limit=(kind==='image'?2:20)*1024*1024;
  if(!types.includes(f.type)||f.size===0||f.size>limit){message('Định dạng hoặc dung lượng tệp không hợp lệ.',true);return}
  const chapter=activeRich();if(!chapter)return;
  const story=current;
  const bytes=[...(story.descriptionRich?.media||[]),...story.chapters.flatMap(c=>c.media||[])].reduce((n,m)=>n+(m.pending?Math.ceil(m.pending.split(',')[1].length*3/4):0),0);
  if(bytes+f.size>40*1024*1024){message('Tổng tệp chưa xuất bản vượt 40 MB/truyện.',true);return}
  if(chapter.media.length>=100){message('Tối đa 100 tệp mỗi chương.',true);return}
  lock(true);
  try{
    const data=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(Error('Không đọc được tệp'));r.readAsDataURL(f)});
    if(current!==story||current.chapters[ci]!==chapter)return;
    const m={id:'m-'+crypto.randomUUID(),kind,src:'',pending:data,alt:f.name.slice(0,500)};
    chapter.media.push(m);
    lock(false);insertMarkup('\n[[media:'+m.id+']]\n');mediaList();message('Đã chèn tệp. Hãy lưu bản nháp; tệp chưa được gửi lên GitHub.')
  }catch(e){message(e.message,true)}finally{lock(false)}
}
$('chapterImage').onchange=e=>attach(e.target,'image');
$('chapterVideo').onchange=e=>attach(e.target,'video');
$('save').onclick=async()=>{flush();lock(true);try{const d=await api('save',{story:current,base});drafts[current.id]=d;current=clone(d.story);base=clone(d.base);dirty=false;paint();list();message('Đã lưu bản nháp trên máy. Website không thay đổi.')}catch(e){message(e.message,true)}finally{lock(false)}};
$('discard').onclick=async()=>{if(!confirm('Bỏ bản nháp cục bộ? Bản công khai không thay đổi.'))return;lock(true);try{await api('discard',{id:current.id});delete drafts[current.id];const s=published.find(x=>x.id===current.id);dirty=false;if(s)openStory(s.id);else{current=null;base=null;$('workspace').hidden=true;list()}message('Đã bỏ bản nháp cục bộ.')}catch(e){message(e.message,true)}finally{lock(false)}};
$('publish').onclick=async()=>{flush();const nums=new Set(current.chapters.filter(c=>c.publish).map(c=>c.number));const removed=(base?.chapters||[]).filter(c=>!nums.has(c.number));if(removed.length&&!confirm('Các chương sau sẽ bị gỡ khỏi bản công khai: '+removed.map(c=>c.number).join(', ')+'. Đồng ý?'))return;if(!confirm('Xuất bản truyện "'+current.title+'" với '+nums.size+' chương đã chọn lên Supabase?'))return;lock(true);try{const r=await api('publish',{story:current,base,allowRemove:removed.length>0});current=r.story;base=r.base;drafts[current.id]={story:clone(current),base:clone(base)};published=[base,...published.filter(s=>s.id!==base.id)];dirty=false;paint();list();message('Supabase đã lưu '+r.commit.oid+'.'+(r.warning?'\n'+r.warning:''))}catch(e){message(e.message+' Bản nháp có thể đã được lưu; kiểm tra Supabase nếu kết quả không rõ.',true)}finally{lock(false)}};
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
    message('Đã gỡ truyện khỏi kho công khai. Bản nháp vẫn ở máy. Trạng thái: '+r.commit.oid+'. Kiểm tra Actions để xác nhận triển khai.'+(r.warning?'\n'+r.warning:''));
  }catch(e){message(e.message+' Kiểm tra Supabase trước khi thao tác lại.',true)}
  finally{lock(false)}
};
addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue=''}});
let introSelection=[0,0];
function activeIntro(){if(!current)return null;const r=current.descriptionRich||{format:'rich-v1',media:[]};r.font=$('introFont').value;r.size=Number($('introSize').value);r.media=r.media||[];current.descriptionRich=r;return r}
function rememberIntro(){const t=$('description');introSelection=[t.selectionStart,t.selectionEnd]}
for(const event of ['select','click','keyup','input','blur'])$('description').addEventListener(event,rememberIntro);
function showIntro(){const r=current.descriptionRich;$('introFont').value=r?.font||'serif';$('introSize').value=String(r?.size||20);$('introImage').value='';$('introVideo').value='';$('introPreviewPaper').hidden=true;introSelection=[0,0];introMediaList()}
function insertIntro(open,close=''){if(busy||!activeIntro())return;const t=$('description'),a=Math.min(introSelection[0],t.value.length),b=Math.min(introSelection[1],t.value.length),chosen=t.value.slice(a,b);t.setRangeText(open+chosen+close,a,b,'end');t.focus();t.setSelectionRange(a+open.length,a+open.length+chosen.length);rememberIntro();mark()}
for(const b of $('introToolbar').querySelectorAll('[data-format]'))b.onclick=()=>insertIntro('['+b.dataset.format+']','[/'+b.dataset.format+']');
$('introSelectionFont').onchange=()=>{const v=$('introSelectionFont').value;if(v)insertIntro('[font='+v+']','[/font]');$('introSelectionFont').value=''};
$('introSelectionSize').onchange=()=>{const v=$('introSelectionSize').value;if(v)insertIntro('[size='+v+']','[/size]');$('introSelectionSize').value=''};
for(const id of ['introFont','introSize'])$(id).onchange=()=>{activeIntro();mark()};
function introMediaList(){const root=$('introMediaList');root.replaceChildren();for(const m of current?.descriptionRich?.media||[]){const row=document.createElement('div');row.className='media-row';const name=document.createElement('span');name.textContent=(m.kind==='video'?'Video':'Ảnh')+' · '+(m.alt||m.id.slice(0,12))+(m.pending?' · Tệp cục bộ':' · Đã tải lên');row.append(name);for(const [label,handler] of [['Chú thích',()=>{const v=prompt('Chú thích ảnh/video',m.alt||'');if(v!==null){m.alt=v.slice(0,500);mark();introMediaList()}}],['Chèn lại',()=>insertIntro('\n[[media:'+m.id+']]\n')],['Bỏ tệp',()=>{if(!confirm('Bỏ tệp và mọi vị trí chèn trong giới thiệu?'))return;current.descriptionRich.media=current.descriptionRich.media.filter(x=>x.id!==m.id);$('description').value=$('description').value.split('[[media:'+m.id+']]').join('');rememberIntro();mark();introMediaList()}]]){const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=()=>{if(!busy)handler()};row.append(b)}root.append(row)}}
async function attachIntro(input,kind){const f=input.files[0];input.value='';if(!f||busy||!current)return;const types=kind==='image'?['image/png','image/jpeg','image/webp']:['video/mp4','video/webm'];if(!types.includes(f.type)||!f.size||f.size>(kind==='image'?2:20)*1024*1024){message('Định dạng hoặc dung lượng tệp không hợp lệ.',true);return}const r=activeIntro(),story=current;const bytes=[...r.media,...story.chapters.flatMap(c=>c.media||[])].reduce((n,m)=>n+(m.pending?Math.ceil(m.pending.split(',')[1].length*3/4):0),0);if(bytes+f.size>40*1024*1024||r.media.length>=100){message('Vượt giới hạn tệp của truyện hoặc giới thiệu.',true);return}lock(true);try{const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(Error('Không đọc được tệp'));reader.readAsDataURL(f)});if(current!==story)return;const m={id:'m-'+crypto.randomUUID(),kind,src:'',pending:data,alt:f.name.slice(0,500)};r.media.push(m);lock(false);insertIntro('\n[[media:'+m.id+']]\n');introMediaList();message('Đã chèn tệp vào giới thiệu; hãy lưu bản nháp.') }catch(e){message(e.message,true)}finally{lock(false)}}
$('introImage').onchange=e=>attachIntro(e.target,'image');
$('introVideo').onchange=e=>attachIntro(e.target,'video');
$('introPreview').onclick=()=>{flush();window.YDChapter.render($('introPreviewPaper'),{...(current.descriptionRich||{}),content:current.description},{local:true,base:'/'});$('introPreviewPaper').hidden=false};

$('bulkPrice').onclick=()=>{if(!current||busy)return;flush();const a=Number($('priceFrom').value),b=Number($('priceTo').value),p=Number($('priceAll').value);if(![a,b,p].every(Number.isInteger)||a<1||b<a||p<0||p>99999){message('Khoảng chương hoặc giá không hợp lệ.',true);return}if(!confirm('Áp dụng giá '+p+' Hoa Quỳnh cho chương '+a+' đến '+b+'?'))return;for(const c of current.chapters)if(c.number>=a&&c.number<=b)c.coinPrice=p;mark();showChapter();chapterOptions()};
$('loadReaders').onclick=async()=>{
  const box=$('readerList');box.textContent='Đang tải…';
  try{
    const r=await api('readers');box.replaceChildren();
    if(!r.readers.length){box.textContent='Chưa có độc giả.';return}
    for(const u of r.readers){
      const row=document.createElement('div');row.className='media-row';
      const info=document.createElement('span');info.textContent=(u.email||u.id)+' · '+(u.blocked?'Đã khóa':'Hoạt động')+' · Mã '+(u.reader_code||'chưa cấp');
      const b=document.createElement('button');b.textContent=u.blocked?'Mở khóa':'Khóa';
      b.onclick=async()=>{if(!confirm((u.blocked?'Mở khóa ':'Khóa ')+(u.email||u.id)+'?'))return;b.disabled=true;try{await api('block-reader',{userId:u.id,blocked:!u.blocked});$('loadReaders').click()}catch(e){message(e.message,true);b.disabled=false}};
      const balance=document.createElement('span');balance.textContent=' · Hoa Quỳnh: '+(r.wallets.find(w=>w.user_id===u.id)?.balance||0);const grant=document.createElement('button');grant.textContent='Cấp hoa';let pending=null;grant.onclick=async()=>{if(!pending){const amount=Number(prompt('Số Hoa Quỳnh cấp (1–1000000):'));if(!Number.isInteger(amount)||amount<1||amount>1000000)return;const reason=prompt('Lý do / mã giao dịch đã xác nhận:');if(!reason?.trim()||!confirm('Cấp '+amount+' hoa cho '+(u.email||u.id)+'?'))return;pending={userId:u.id,amount,reason,ref:crypto.randomUUID()}}grant.disabled=true;try{const x=await api('grant-coins',pending);pending=null;balance.textContent=' · Hoa Quỳnh: '+x.balance;message('Đã cấp hoa.')}catch(e){message(e.message+' Nếu thử lại, dùng cùng nút để tránh cấp trùng.',true)}finally{grant.disabled=false}};row.append(info,balance,b,grant);box.append(row)
    }
  }catch(e){box.textContent=e.message}
};
$('backupNow').onclick=async()=>{const b=$('backupNow');if(!confirm('Tạo ZIP chứa nội dung truyện, thông tin độc giả và bản nháp trên máy? Không chia sẻ ZIP.'))return;b.disabled=true;try{const r=await api('backup',{});message('Đã sao lưu: '+r.path)}catch(e){message(e.message,true)}finally{b.disabled=false}};

$('loadViews').onclick=async()=>{if(!current||!base)return;const id=current.id;try{const r=await api('views');if(current?.id===id)$('viewValue').value=r.views.find(x=>x.story_id===id)?.views||0}catch(e){message(e.message,true)}};
$('setViews').onclick=async()=>{if(!current||!base||busy)return;const raw=$('viewValue').value;if(!/^\d+$/.test(raw)||!confirm('Đặt lại tổng lượt xem hiển thị thành '+raw+'?'))return;const id=current.id;try{const r=await api('set-views',{id,views:Number(raw)});if(current?.id===id)$('viewValue').value=r.views;message('Đã chỉnh lượt xem. Đây là số hiển thị do tác giả điều chỉnh.')}catch(e){message(e.message,true)}};
let taskMode=false;
function taskText(tag,text){const n=document.createElement(tag);n.textContent=text;return n}
async function loadTasks(){
 const root=$('taskOverview');root.textContent='Đang tải…';
 try{
 const r=await api('task-review');if(!taskMode)return;
 const who=id=>r.readers.find(u=>u.id===id)?.email||id;
 root.textContent='Chờ duyệt: '+r.shares.filter(x=>x.status==='pending').length+' chia sẻ · '+r.referrals.filter(x=>x.status==='pending').length+' mã mời · '+r.donations.length+' donate đã xác nhận.';
 function renderQueue(id,rows,kind){const box=$(id);box.replaceChildren();if(!rows.length){box.textContent='Chưa có yêu cầu.';return}for(const x of rows){const card=document.createElement('div');card.className='task-review-row';card.append(taskText('strong',kind==='share'?who(x.user_id):who(x.inviter_id)+' → '+who(x.invitee)),taskText('p',x.created_at+' · '+x.status));if(kind==='share'){const p=taskText('p',x.proof);card.append(p);try{const u=new URL(x.proof);if(u.protocol==='https:'&&['facebook.com','www.facebook.com','tiktok.com','www.tiktok.com','threads.com','threads.net','x.com','instagram.com','www.instagram.com'].includes(u.hostname)){const a=taskText('a','Mở bài đăng để kiểm tra');a.href=u.href;a.target='_blank';a.rel='noopener noreferrer';card.append(a)}}catch{}}if(x.status==='pending'){for(const decision of ['approved','rejected']){const b=taskText('button',decision==='approved'?'Duyệt thưởng':'Từ chối');b.onclick=async()=>{if(!confirm(decision==='approved'?'Xác nhận đã kiểm tra đủ điều kiện và cộng hoa?':'Từ chối yêu cầu này?'))return;b.disabled=true;try{await api('review-task',{kind,id:x.id,decision});message('Đã xử lý yêu cầu.');await loadTasks()}catch(e){message(e.message,true);b.disabled=false}};card.append(b)}}box.append(card)}}
 renderQueue('shareQueue',r.shares,'share');renderQueue('inviteQueue',r.referrals,'invite');
 const select=$('donateReader'),previous=select.value;select.replaceChildren(new Option('Chọn độc giả',''));for(const u of r.readers)select.append(new Option(u.email||u.id,u.id));select.value=previous;
 const list=$('donationList');list.replaceChildren();if(!r.donations.length)list.textContent='Chưa có giao dịch.';for(const d of r.donations){list.append(taskText('p',who(d.user_id)+' · '+Number(d.vnd).toLocaleString('vi-VN')+'đ · '+d.reward+' hoa'+(d.first_payment?' · lần đầu ×2':'')+' · '+d.payment_ref))}
 }catch(e){root.textContent=e.message}
}
$('openTasks').onclick=()=>{if(busy)return;taskMode=true;$('workspace').hidden=true;$('taskWorkspace').hidden=false;loadTasks()};
$('closeTasks').onclick=()=>{taskMode=false;$('taskWorkspace').hidden=true;$('workspace').hidden=!current};
$('refreshTasks').onclick=loadTasks;
$('confirmDonate').onclick=async()=>{const b=$('confirmDonate'),userId=$('donateReader').value,vnd=Number($('donateVnd').value),paymentRef=$('donateRef').value.trim();if(!userId||!Number.isInteger(vnd)||vnd<1000||vnd>500000000||paymentRef.length<4){message('Điền đủ dữ liệu giao dịch.',true);return}if(!confirm('Đã đối chiếu ngân hàng và xác nhận '+vnd.toLocaleString('vi-VN')+'đ, mã '+paymentRef+'?'))return;b.disabled=true;try{const r=await api('confirm-donation',{userId,vnd,paymentRef,verified:true});message((r.already?'Giao dịch đã được ghi nhận: ':'Đã xác nhận: ')+r.reward+' Hoa Quỳnh');$('donateVnd').value='';$('donateRef').value='';await loadTasks()}catch(e){message(e.message,true)}finally{b.disabled=false}};
refresh();
