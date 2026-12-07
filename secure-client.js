'use strict';
window.YDSecure=(()=>{
 const config=window.YD_CONFIG||{}, returnKey='yd-v2-return';
 let client=null,widget=null,readerState={favorites:[],progress:{}},session=null;
 const errors={locked:'Chương cần mở khóa.',insufficient:'Bạn chưa đủ Hoa Quỳnh.',price_changed:'Giá đã đổi, hãy tải lại chương.',proof:'Vui lòng nhập link trực tiếp của bài đăng công khai.',duplicate:'Link này đã được gửi.',share_limit:'Hôm nay bạn đã gửi một yêu cầu.',invite_limit:'Hôm nay bạn đã thử nhập mã.',invite_used:'Tài khoản đã liên kết mã mời.',invite_invalid:'Mã mời không hợp lệ.',login:'Bạn cần đăng nhập bằng Google.',captcha:'Cần xác minh CAPTCHA trước khi đọc.',blocked:'Tài khoản của bạn đang bị khóa.',rate:'Bạn đang tải nội dung quá nhanh. Hãy thử lại sau.',not_found:'Không tìm thấy truyện hoặc chương.',backend:'Máy chủ chưa sẵn sàng. Vui lòng thử lại sau.'};
 function failure(code){const e=new Error(errors[code]||'Không thể thực hiện yêu cầu.');e.code=code;return e}
 async function call(action,params={}){
   if(!client)throw failure('backend');
   const headers={'Content-Type':'application/json',apikey:config.key};
   if(session?.access_token)headers.Authorization='Bearer '+session.access_token;
   const r=await fetch(config.url+'/functions/v1/yd-reader',{method:'POST',headers,body:JSON.stringify({action,...params}),cache:'no-store'});
   const data=await r.json();if(!r.ok){const e=failure(data.error||'backend');e.price=data.price;throw e}return data
 }
 function cleanRoute(value){return /^#(?:story\/[A-Za-z0-9_-]{1,100}|read\/[A-Za-z0-9_-]{1,100}\/[0-9]+|saved|tasks|donate)$/.test(value||'')?value:'#home'}
 function clear(){readerState={favorites:[],progress:{}};if(widget!==null&&window.turnstile){try{window.turnstile.remove(widget)}catch{}widget=null}}
 async function start(onChange){
   if(!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(config.url||'')||!config.key||!config.siteKey||!window.supabase)throw failure('backend');
   client=window.supabase.createClient(config.url,config.key,{auth:{flowType:'pkce',detectSessionInUrl:true,persistSession:true,autoRefreshToken:true}});
   const r=await client.auth.getSession();session=r.data.session;
   if(session){try{readerState=await call('state')}catch(e){if(e.code==='login'){await client.auth.signOut({scope:'local'});session=null}else if(e.code!=='blocked')throw e}}
   const route=sessionStorage.getItem(returnKey);if(session&&route){sessionStorage.removeItem(returnKey);history.replaceState(null,'',location.pathname+cleanRoute(route))}
   client.auth.onAuthStateChange((event,s)=>{const previous=session?.user?.id;session=s;if(event==='SIGNED_OUT'||(previous&&previous!==s?.user?.id)){clear();setTimeout(onChange,0)}});
   return (await call('catalog')).stories
 }
 async function login(){sessionStorage.setItem(returnKey,cleanRoute(location.hash));const r=await client.auth.signInWithOAuth({provider:'google',options:{redirectTo:location.origin+location.pathname}});if(r.error)throw failure('login')}
 async function logout(){const r=await client.auth.signOut();if(r.error)throw failure('backend');clear();location.hash='home'}
 function authPanel(root,code,retry){
   clearWidget();root.replaceChildren();const box=document.createElement('section');box.className='yd-gate';root.append(box);
   const h=document.createElement('h1');h.textContent=code==='login'?'Đăng nhập để đọc truyện':code==='captcha'?'Xác minh bạn là người đọc':'Không thể mở truyện';box.append(h);
   const p=document.createElement('p');p.textContent=errors[code]||errors.backend;box.append(p);
   if(code==='login'){const b=document.createElement('button');b.className='btn primary';b.textContent='Đăng nhập bằng Google';b.onclick=()=>login().catch(e=>p.textContent=e.message);box.append(b)}
   if(code==='captcha'){const target=document.createElement('div');box.append(target);let tries=0;const show=()=>{if(!target.isConnected)return;if(!window.turnstile?.render){if(++tries<50)setTimeout(show,200);else p.textContent='Không tải được CAPTCHA. Hãy kiểm tra kết nối.';return}widget=window.turnstile.render(target,{sitekey:config.siteKey,action:'read',callback:async token=>{try{await call('verify',{token});readerState=await call('state');if(target.isConnected){clearWidget();retry()}}catch(e){if(target.isConnected){p.textContent=e.message;if(widget!==null)window.turnstile.reset(widget)}}},'error-callback':()=>{p.textContent='CAPTCHA chưa thành công. Hãy thử lại.'}})};show()}
   const a=document.createElement('a');a.href='#library';a.className='btn secondary';a.textContent='Về kho truyện';box.append(a)
 }
 function clearWidget(){if(widget!==null&&window.turnstile){try{window.turnstile.remove(widget)}catch{}widget=null}}
 function addWatermark(root,code){if(!root||!code)return;const mark=document.createElement('div');mark.className='yd-watermark';mark.textContent='Mã độc giả: '+code;root.prepend(mark)}
 return {start,login,logout,call,authPanel,clearWidget,addWatermark,get state(){return readerState},get loggedIn(){return !!session},async favorite(id,value){await call('favorite',{id,value});readerState.favorites=value?[...new Set([...readerState.favorites,id])]:readerState.favorites.filter(x=>x!==id)},progress(id,n){readerState.progress[id]=n}};
})();
