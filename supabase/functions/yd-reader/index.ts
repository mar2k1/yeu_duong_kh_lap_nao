import { createClient } from "npm:@supabase/supabase-js@2.95.0";
const env=(k:string)=>Deno.env.get(k)||"";
const url=env("SUPABASE_URL");
const pick=(k:string)=>{try{return Object.values(JSON.parse(env(k)))[0] as string||""}catch{return ""}};
const publicKey=pick("SUPABASE_PUBLISHABLE_KEYS")||env("SUPABASE_ANON_KEY");
const secretKey=pick("SUPABASE_SECRET_KEYS")||env("SUPABASE_SERVICE_ROLE_KEY");
const origin=env("YD_ORIGIN")||"https://mar2k1.github.io";
const hostname=env("YD_HOSTNAME")||"mar2k1.github.io";
const db=createClient(url,secretKey,{auth:{persistSession:false,autoRefreshToken:false}});
const auth=createClient(url,publicKey,{auth:{persistSession:false,autoRefreshToken:false}});
const cors={"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"POST, OPTIONS","Vary":"Origin","Cache-Control":"no-store"};
const response=(x:unknown,status=200)=>new Response(JSON.stringify(x),{status,headers:{...cors,"Content-Type":"application/json"}});
class Fault extends Error{constructor(public code:string,public status:number){super(code)}}
const check=(r:any)=>{if(r.error)throw new Fault("backend",503);return r.data};
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const storyId=/^[A-Za-z0-9_-]{1,100}$/;
const mediaPath=/^media\/[A-Za-z0-9_-]+-[a-f0-9]{24}\.(jpg|png|webp|mp4|webm)$/;
async function signed(rich:any){
 if(!rich||!Array.isArray(rich.media))return rich;
 return {...rich,media:await Promise.all(rich.media.map(async(m:any)=>{
  if(!mediaPath.test(m.src||""))throw new Fault("invalid_media",503);
  const d=check(await db.storage.from("yd-private").createSignedUrl(m.src,900));
  return {id:m.id,kind:m.kind,alt:m.alt,src:m.src,signed:d.signedUrl};
 }))};
}
function claims(token:string){try{const s=token.split(".")[1].replace(/-/g,"+").replace(/_/g,"/");return JSON.parse(atob(s.padEnd(Math.ceil(s.length/4)*4,"=")))}catch{return {}}}
Deno.serve(async req=>{
 if(req.method==="OPTIONS")return new Response(null,{headers:cors});
 if(req.method!=="POST")return response({error:"method"},405);
 if(req.headers.get("origin")&&req.headers.get("origin")!==origin)return response({error:"origin"},403);
 try{
  const raw=await req.text();if(raw.length>100000)throw new Fault("size",413);
  const b=JSON.parse(raw);const action=b.action;
  if(action==="catalog")return response({stories:check(await db.rpc("yd_catalog"))});
  const token=req.headers.get("authorization")?.match(/^Bearer (.+)$/i)?.[1]||"";
  if(!token)throw new Fault("login",401);
  const userResult=await auth.auth.getUser(token);
  const user=userResult.data.user;
  if(userResult.error||!user||user.is_anonymous||!user.identities?.some(i=>i.provider==="google"))throw new Fault("login",401);
  const session=claims(token).session_id;
  if(typeof session!=="string"||!uuid.test(session))throw new Fault("login",401);
  const uid=user.id;
  const sid=typeof b.id==="string"&&storyId.test(b.id)?b.id:"";
  const allowed=["verify","state","detail","chapter","favorite","progress"];
  if(!allowed.includes(action))throw new Fault("action",400);
  const gate=check(await db.rpc("yd_guard",{p_user:uid,p_session:session,p_kind:action,p_target:sid}));
  if(gate!=="ok")throw new Fault(gate,gate==="rate"?429:gate==="login"?401:403);
  if(action==="verify"){
   const secret=env("TURNSTILE_SECRET_KEY");
   if(!secret||typeof b.token!=="string"||b.token.length>2048)throw new Fault("captcha",403);
   const result=await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify",{method:"POST",body:new URLSearchParams({secret,response:b.token})});
   if(!result.ok)throw new Fault("captcha",403);
   const v=await result.json();
   if(!v.success||v.hostname!==hostname||v.action!=="read")throw new Fault("captcha",403);
   check(await db.from("yd_unlocks").upsert({user_id:uid,session_id:session,expires_at:new Date(Date.now()+3600000).toISOString()}));
   return response({verified:true});
  }
  const profile=check(await db.from("yd_readers").select("reader_code").eq("user_id",uid).single());
  if(action==="state"){
   const favorites=check(await db.from("yd_favorites").select("story_id").eq("user_id",uid));
   const progress=check(await db.from("yd_progress").select("story_id,chapter").eq("user_id",uid));
   return response({readerCode:profile.reader_code,favorites:favorites.map((x:any)=>x.story_id),progress:Object.fromEntries(progress.map((x:any)=>[x.story_id,x.chapter]))});
  }
  if(!sid)throw new Fault("id",400);
  const row=check(await db.from("yd_stories").select("document").eq("id",sid).maybeSingle());
  if(!row)throw new Fault("not_found",404);
  const s=row.document, chapters=Array.isArray(s.chapters)?s.chapters:[];
  const meta=chapters.map((c:any)=>({number:c.number,title:c.title,date:c.date}));
  if(action==="detail"){
   const descriptionRich=await signed(s.descriptionRich);
   const views=check(await db.rpc("yd_count_story_view",{p_story:sid,p_user:uid}));
   if(views===null)throw new Fault("blocked",403);
   return response({story:{views,id:sid,title:s.title,author:s.author,cover:s.cover,genres:s.genres,status:s.status,demo:s.demo,description:s.description,descriptionRich,chapters:meta},readerCode:profile.reader_code});
  }
  if(action==="favorite"){
   if(typeof b.value!=="boolean")throw new Fault("value",400);
   if(b.value)check(await db.from("yd_favorites").upsert({user_id:uid,story_id:sid}));
   else check(await db.from("yd_favorites").delete().eq("user_id",uid).eq("story_id",sid));
   return response({ok:true});
  }
  if(!Number.isInteger(b.number))throw new Fault("number",400);
  const c=chapters.find((x:any)=>x.number===b.number);
  if(!c)throw new Fault("not_found",404);
  if(action==="progress"){check(await db.from("yd_progress").upsert({user_id:uid,story_id:sid,chapter:c.number,updated_at:new Date().toISOString()}));return response({ok:true})}
  check(await db.from("yd_progress").upsert({user_id:uid,story_id:sid,chapter:c.number,updated_at:new Date().toISOString()}));
  return response({chapter:await signed(c),story:{id:sid,title:s.title,author:s.author,chapters:meta},readerCode:profile.reader_code});
 }catch(e){return e instanceof Fault?response({error:e.code},e.status):response({error:"backend"},503)}
});
