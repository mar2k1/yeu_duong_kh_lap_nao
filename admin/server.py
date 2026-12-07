#!/usr/bin/env python3
"""Local-only author dashboard. No GitHub token is handled by this application."""
import base64, copy, hashlib, json, os, re, secrets, shutil, subprocess, sys, tempfile, webbrowser
from pathlib import Path
from http.server import HTTPServer, BaseHTTPRequestHandler
from http.cookies import SimpleCookie
from urllib.parse import urlsplit
from datetime import date, datetime, timezone
from urllib.parse import quote, urlencode
from getpass import getpass
import uuid
from maintenance import Client, Problem, backup

OWNER="mar2k1"
REPO=OWNER+"/yeu_duong_kh_lap_nao"
BRANCH="main"
ROOT=Path(__file__).resolve().parent
STORE=Path(os.environ.get("LOCALAPPDATA",str(Path.home()/".local"/"share")))/"YeuDuongAdmin"
DRAFTS=STORE/"drafts-v2.json"
PROJECT="https://qpfwtngmoegqymnjqhah.supabase.co"
DB=None
SESSION=secrets.token_urlsafe(32)
LAUNCH=secrets.token_urlsafe(32)
MAX_BODY=64*1024*1024
MAX_MEDIA_TOTAL=40*1024*1024
def identity():
    if DB is None: raise Problem("Admin chưa kết nối Supabase.")
    return "Supabase · project đã kết nối"

def remote():
    rows=DB.rows("yd_stories","id")
    stories=[x["document"] for x in rows]
    if any(not isinstance(x,dict) or not isinstance(x.get("id"),str) for x in stories):
        raise Problem("Dữ liệu Supabase không hợp lệ.")
    return {r["id"]:r["updated_at"] for r in rows},stories

def media_type(path):
    return {"jpg":"image/jpeg","jpeg":"image/jpeg","png":"image/png","webp":"image/webp","mp4":"video/mp4","webm":"video/webm"}.get(path.rsplit(".",1)[-1])

def upload_files(additions):
    for item in additions:
        path=item["path"]
        bucket="yd-covers" if path.startswith("covers/") else "yd-private"
        raw=base64.b64decode(item["contents"],validate=True)
        kind=media_type(path)
        if not kind: raise Problem("Tệp không được hỗ trợ.")
        DB.call("/storage/v1/object/"+bucket+"/"+quote(path,safe="/"),"POST",raw,{"Content-Type":kind,"x-upsert":"true"})

def verify_media(document):
    for rich in [document.get("descriptionRich") or {},*document.get("chapters",[])]:
        for item in rich.get("media",[]):
            DB.download("yd-private",item["src"])

def row_path(sid,version=None):
    q={"id":"eq."+valid_id(sid)}
    if version is not None:q["updated_at"]="eq."+version
    return "/rest/v1/yd_stories?"+urlencode(q)

def store_story(sid,document,version):
    if len(json.dumps(document,ensure_ascii=False).encode("utf-8"))>8*1024*1024:
        raise Problem("Truyện vượt giới hạn 8 MB.")
    data={"id":sid,"document":document,"updated_at":datetime.now(timezone.utc).isoformat()}
    method="POST" if version is None else "PATCH"
    path="/rest/v1/yd_stories" if version is None else row_path(sid,version)
    rows=DB.call(path,method,data,{"Prefer":"return=representation"})
    if not isinstance(rows,list) or len(rows)!=1 or rows[0].get("document")!=document:
        raise Problem("Dữ liệu đã thay đổi hoặc chưa xác nhận được lần xuất bản. Tải lại và đối chiếu.")
    return {"oid":rows[0]["updated_at"],"url":PROJECT}

def read_drafts():
    if not DRAFTS.exists(): return {}
    try:
        data=json.loads(DRAFTS.read_text(encoding="utf-8"))
        if not isinstance(data,dict): raise ValueError()
        return data
    except (OSError,ValueError): raise Problem("Bản nháp trên máy không đọc được; hãy sao lưu và kiểm tra drafts.json.")

def write_drafts(data):
    STORE.mkdir(mode=0o700,parents=True,exist_ok=True)
    fd,tmp=tempfile.mkstemp(prefix="draft-",suffix=".tmp",dir=STORE)
    try:
        with os.fdopen(fd,"w",encoding="utf-8") as f:
            json.dump(data,f,ensure_ascii=False,indent=2)
            f.flush(); os.fsync(f.fileno())
        os.replace(tmp,DRAFTS)
    finally:
        if os.path.exists(tmp): os.unlink(tmp)

def valid_id(s):
    if not isinstance(s,str) or not re.fullmatch(r"[a-zA-Z0-9_-]{1,100}",s):
        raise Problem("ID truyện không hợp lệ.")
    return s

def text(v,limit,field):
    if not isinstance(v,str) or len(v)>limit: raise Problem(field+" không hợp lệ hoặc quá dài.")
    return v

def validate_cover(value):
    if not value: return None
    if not isinstance(value,str): raise Problem("Ảnh không hợp lệ.")
    m=re.fullmatch(r"data:image/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)",value)
    if not m: raise Problem("Chỉ chấp nhận ảnh PNG, JPEG hoặc WebP.")
    try: data=base64.b64decode(m[2],validate=True)
    except ValueError: raise Problem("Ảnh không hợp lệ.")
    kind=m[1]
    ok=(kind=="png" and data.startswith(b"\x89PNG\r\n\x1a\n")) or (kind=="jpeg" and data.startswith(b"\xff\xd8\xff")) or (kind=="webp" and data[:4]==b"RIFF" and data[8:12]==b"WEBP")
    if not ok or not 0<len(data)<=2*1024*1024: raise Problem("Ảnh không đúng loại hoặc vượt 2 MB.")
    return ("jpg" if kind=="jpeg" else kind,data)

def media_bytes(value, kind):
    if not isinstance(value,str): raise Problem("Dữ liệu tệp không hợp lệ.")
    if kind=="image": return validate_cover(value)
    m=re.fullmatch(r"data:video/(mp4|webm);base64,([A-Za-z0-9+/=]+)",value)
    if not m: raise Problem("Video chỉ nhận MP4 hoặc WebM.")
    try: data=base64.b64decode(m[2],validate=True)
    except ValueError: raise Problem("Video không hợp lệ.")
    ok=(m[1]=="mp4" and len(data)>12 and data[4:8]==b"ftyp") or (m[1]=="webm" and data[:4]==b"\x1a\x45\xdf\xa3")
    if not ok or not 0<len(data)<=20*1024*1024: raise Problem("Video không đúng loại hoặc vượt 20 MB.")
    return m[1],data

def clean_chapter_media(c, used_bytes):
    items=c.get("media",[])
    if not isinstance(items,list) or len(items)>100: raise Problem("Danh sách tệp chương không hợp lệ (tối đa 100).")
    cleaned=[]; seen=set()
    for m in items:
        if not isinstance(m,dict): raise Problem("Tệp không hợp lệ.")
        mid=valid_id(m.get("id"))
        if mid in seen: raise Problem("Mã tệp trùng.")
        seen.add(mid)
        kind=m.get("kind")
        if kind not in ("image","video"): raise Problem("Loại tệp không hợp lệ.")
        src=text(m.get("src",""),240,"Đường dẫn tệp")
        pending=m.get("pending","")
        if src:
            exts=r"(jpg|png|webp)" if kind=="image" else r"(mp4|webm)"
            if not re.fullmatch(r"media/[a-zA-Z0-9_-]+-[a-f0-9]{24}\."+exts,src): raise Problem("Đường dẫn tệp không hợp lệ.")
        if pending:
            result=media_bytes(pending,kind)
            if not result: raise Problem("Tệp trống.")
            used_bytes[0]+=len(result[1])
            if used_bytes[0]>MAX_MEDIA_TOTAL: raise Problem("Tổng tệp chưa xuất bản của truyện vượt 40 MB.")
        elif not src: raise Problem("Tệp thiếu dữ liệu.")
        cleaned.append({"id":mid,"kind":kind,"src":src,"pending":pending,"alt":text(m.get("alt",""),500,"Chú thích")})
    return cleaned

def public_chapter(c,sid,additions):
    result={k:c[k] for k in ("number","title","date","content")}
    result["coinPrice"]=c.get("coinPrice",0)
    if c.get("format")!="rich-v1": return result
    result.update({"format":"rich-v1","font":c["font"],"size":c["size"],"media":[]})
    refs=set(re.findall(r"\[\[media:([a-zA-Z0-9_-]{1,100})\]\]",c["content"]))
    available={m["id"] for m in c["media"]}
    if refs-available: raise Problem("Chương "+str(c["number"])+" có vị trí ảnh/video nhưng thiếu tệp tương ứng.")
    for m in c["media"]:
        if m["id"] not in refs: continue
        src=m["src"]
        if m["pending"]:
            ext,data=media_bytes(m["pending"],m["kind"])
            src="media/"+sid+"-"+hashlib.sha256(data).hexdigest()[:24]+"."+ext
            if not any(x["path"]==src for x in additions):
                additions.append({"path":src,"contents":base64.b64encode(data).decode("ascii")})
        result["media"].append({"id":m["id"],"kind":m["kind"],"src":src,"alt":m["alt"]})
    return result

def clean_draft(s):
    if not isinstance(s,dict): raise Problem("Bản nháp không hợp lệ.")
    out={"id":valid_id(s.get("id"))}
    for k,lim in [("title",300),("author",200),("description",100000),("cover",2000)]:
        out[k]=text(s.get(k,""),lim,k)
    if out["cover"] and not re.fullmatch(r"(?:https://[^\s]+|covers/[A-Za-z0-9._-]+\.(?:jpg|jpeg|png|webp))",out["cover"]):
        raise Problem("Ảnh bìa cần URL HTTPS hoặc đường dẫn covers/ hợp lệ.")
    out["theme"]=s.get("theme") or "default"
    if out["theme"] not in ("default","dark-romance","quynh","vintage","youth","romantic","minimal"): raise Problem("Theme không hợp lệ.")
    out["status"]=s.get("status")
    if out["status"] not in ("ongoing","complete"): raise Problem("Trạng thái truyện không hợp lệ.")
    genres=s.get("genres",[])
    if not isinstance(genres,list) or len(genres)>30: raise Problem("Danh sách thể loại không hợp lệ.")
    out["genres"]=[text(g,100,"Thể loại") for g in genres]
    out["demo"]=s.get("demo") is True
    out["pendingCover"]=s.get("pendingCover","")
    validate_cover(out["pendingCover"])
    cs=s.get("chapters",[])
    if not isinstance(cs,list) or len(cs)>1000: raise Problem("Danh sách chương không hợp lệ (tối đa 1000).")
    out["chapters"]=[]
    used_bytes=[0]
    rich=s.get("descriptionRich")
    if rich is not None:
        if not isinstance(rich,dict) or rich.get("format")!="rich-v1": raise Problem("Định dạng giới thiệu không hợp lệ.")
        font=rich.get("font","serif"); size=rich.get("size",20)
        if font not in ("serif","sans","book","mono") or type(size) is not int or size not in (16,18,20,22,24,26,28,30): raise Problem("Font/cỡ chữ giới thiệu không hợp lệ.")
        out["descriptionRich"]={"format":"rich-v1","font":font,"size":size,"media":clean_chapter_media(rich,used_bytes)}
    for c in cs:
        if not isinstance(c,dict): raise Problem("Chương không hợp lệ.")
        n=c.get("number")
        if type(n) is not int or not 1<=n<=100000: raise Problem("Số chương phải là số nguyên dương.")
        d=text(c.get("date",""),10,"Ngày đăng")
        if d:
            try: date.fromisoformat(d)
            except ValueError: raise Problem("Ngày đăng không hợp lệ.")
        chapter={"number":n,"title":text(c.get("title",""),300,"Tên chương"),"date":d,"content":text(c.get("content",""),500000,"Nội dung"),"publish":c.get("publish") is True}
        price=c.get("coinPrice",0)
        if type(price) is not int or not 0<=price<=99999: raise Problem("Giá hoa phải từ 0 đến 99999.")
        chapter["coinPrice"]=price
        if c.get("format")=="rich-v1":
            font=c.get("font","serif"); size=c.get("size",20)
            if font not in ("serif","sans","book","mono") or type(size) is not int or size not in (16,18,20,22,24,26,28,30):
                raise Problem("Font hoặc cỡ chữ không hợp lệ.")
            chapter.update({"format":"rich-v1","font":font,"size":size,"media":clean_chapter_media(c,used_bytes)})
        out["chapters"].append(chapter)
    if len({c["number"] for c in out["chapters"]})!=len(out["chapters"]): raise Problem("Số chương bị trùng.")
    return out

def save(payload):
    story=clean_draft(payload.get("story"))
    drafts=read_drafts(); sid=story["id"]
    # Preserve the original public snapshot for conflict detection.
    base=drafts[sid]["base"] if sid in drafts else payload.get("base")
    if base is not None and (not isinstance(base,dict) or base.get("id")!=sid):
        raise Problem("Dữ liệu đối chiếu không hợp lệ.")
    drafts[sid]={"story":story,"base":base}
    write_drafts(drafts)
    return drafts[sid]



def delete_story(payload):
    """Remove only from the published catalog; keep a local private copy."""
    identity()
    sid=valid_id(payload.get("id"))
    if payload.get("confirmId")!=sid: raise Problem("Chưa xác nhận xóa truyện.")
    head,stories=remote()
    public=next((x for x in stories if x["id"]==sid),None)
    if public is None: raise Problem("Truyện không còn trên website. Hãy tải lại.")
    if public!=payload.get("base"): raise Problem("Truyện công khai đã thay đổi. Hãy tải lại và đối chiếu trước khi xóa.")
    saved=save({"story":payload.get("story"),"base":public})
    if saved["story"]["id"]!=sid or saved["base"]!=public: raise Problem("Bản nháp đang xung đột; không xóa.")
    remaining=[x for x in stories if x["id"]!=sid]
    data=(json.dumps(remaining,ensure_ascii=False,indent=2)+"\n").encode("utf-8")
    rows=DB.call(row_path(sid,head[sid]),"DELETE",extra={"Prefer":"return=representation"})
    if not isinstance(rows,list) or len(rows)!=1: raise Problem("Truyện đã thay đổi; không gỡ.")
    commit={"oid":"đã gỡ","url":PROJECT}
    draft=saved["story"]
    for c in draft["chapters"]: c["publish"]=False
    drafts=read_drafts(); drafts[sid]={"story":draft,"base":None}
    try: write_drafts(drafts)
    except OSError: return {"commit":commit,"story":draft,"base":None,"warning":"Đã gỡ truyện khỏi website, nhưng chưa cập nhật được bản nháp. Kiểm tra Supabase trước khi thao tác tiếp."}
    return {"commit":commit,"story":draft,"base":None}

def publish(payload):
    identity()
    saved=save(payload)
    story=saved["story"]; sid=story["id"]
    if not story["title"].strip(): raise Problem("Truyện cần có tên trước khi xuất bản.")
    head,stories=remote()
    current=next((x for x in stories if x["id"]==sid),None)
    if current!=saved["base"]: raise Problem("Truyện công khai đã thay đổi kể từ lúc mở bản nháp. Bản nháp vẫn an toàn; xuất bản bị dừng để tránh ghi đè. Hãy sao lưu, đối chiếu và nhập lại thay đổi.")
    additions=[]
    selected=[public_chapter(c,sid,additions) for c in story["chapters"] if c["publish"]]
    if any(not c["content"].strip() for c in selected): raise Problem("Một chương được chọn xuất bản chưa có nội dung.")
    oldnums={c["number"] for c in (current or {}).get("chapters",[])}
    removed=oldnums-{c["number"] for c in selected}
    if removed and payload.get("allowRemove") is not True:
        raise Problem("Có chương công khai sẽ bị gỡ; cần xác nhận riêng.")
    public=copy.deepcopy(current or {})
    public.update({k:story[k] for k in ("id","title","author","description","cover","status","genres","demo","theme")})
    public["chapters"]=sorted(selected,key=lambda c:c["number"])
    if story.get("descriptionRich"):
        intro=public_chapter({**story["descriptionRich"],"number":0,"title":"","date":"","content":story["description"]},sid,additions)
        public["descriptionRich"]={k:intro[k] for k in ("format","font","size","media")}
    else: public.pop("descriptionRich",None)
    cover=validate_cover(story["pendingCover"])
    if cover:
        ext,data=cover
        path="covers/"+sid+"-"+hashlib.sha256(data).hexdigest()[:16]+"."+ext
        public["cover"]=PROJECT+"/storage/v1/object/public/yd-covers/"+path
        additions.append({"path":path,"contents":base64.b64encode(data).decode("ascii")})
    if current is None: stories.insert(0,public)
    else: stories=[public if x["id"]==sid else x for x in stories]
    data=(json.dumps(stories,ensure_ascii=False,indent=2)+"\n").encode("utf-8")
    if len(data)>8*1024*1024: raise Problem("Kho truyện đã vượt giới hạn 8 MB của phiên bản admin này.")
    additions.append({"path":"stories.json","contents":base64.b64encode(data).decode("ascii")})
    if public["cover"].startswith("covers/"):
        raise Problem("Ảnh bìa cũ trên GitHub cần tải lại hoặc thay bằng URL HTTPS.")
    upload_files(additions)
    verify_media(public)
    commit=store_story(sid,public,head.get(sid))
    story["cover"]=public["cover"]; story["pendingCover"]=""
    if story.get("descriptionRich"):
        paths={m["id"]:m["src"] for m in public["descriptionRich"]["media"]}
        for m in story["descriptionRich"]["media"]:
            if m["id"] in paths: m["src"]=paths[m["id"]]; m["pending"]=""
    for c in story["chapters"]:
        if not c["publish"] or c.get("format")!="rich-v1": continue
        pub=next(x for x in selected if x["number"]==c["number"])
        paths={m["id"]:m["src"] for m in pub.get("media",[])}
        for m in c.get("media",[]):
            if m["id"] in paths: m["src"]=paths[m["id"]]; m["pending"]=""
    drafts=read_drafts(); drafts[sid]={"story":story,"base":public}
    try: write_drafts(drafts)
    except OSError: return {"commit":commit,"story":story,"base":public,"warning":"Xuất bản thành công nhưng không lưu được trạng thái bản nháp. Đối chiếu GitHub trước khi thử lại."}
    return {"commit":commit,"story":story,"base":public}

class Handler(BaseHTTPRequestHandler):
    def log_message(self,*args): pass
    def reply(self,status,body,kind="application/json; charset=utf-8",extra=None):
        if isinstance(body,dict): body=json.dumps(body,ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type",kind)
        self.send_header("Content-Length",str(len(body)))
        self.send_header("Cache-Control","no-store")
        self.send_header("X-Content-Type-Options","nosniff")
        self.send_header("Referrer-Policy","no-referrer")
        self.send_header("X-Frame-Options","DENY")
        self.send_header("Content-Security-Policy","default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data: https://mar2k1.github.io; media-src 'self' data: https://mar2k1.github.io; connect-src 'self'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'")
        if extra:
            for k,v in extra.items(): self.send_header(k,v)
        self.end_headers(); self.wfile.write(body)
    def host_ok(self): return self.headers.get("Host")==f"127.0.0.1:{self.server.server_port}"
    def authorized(self):
        try:
            cookie=SimpleCookie(self.headers.get("Cookie",""))
            return self.host_ok() and secrets.compare_digest(cookie["ydadmin"].value,SESSION)
        except (KeyError,ValueError): return False
    def do_GET(self):
        global LAUNCH
        path=urlsplit(self.path).path
        if self.host_ok() and LAUNCH and secrets.compare_digest(path,"/start/"+LAUNCH):
            LAUNCH=""
            return self.reply(303,b"",extra={"Location":"/","Set-Cookie":"ydadmin="+SESSION+"; HttpOnly; SameSite=Strict; Path=/"})
        if not self.authorized(): return self.reply(403,{"error":"Mở admin bằng chương trình Start-Admin.cmd."})
        try:
            static={"/":("dashboard.html","text/html"),"/dashboard.js":("dashboard.js","text/javascript"),"/dashboard.css":("dashboard.css","text/css"),"/chapter-render.js":("chapter-render.js","text/javascript")}
            if path in static:
                name,kind=static[path]; return self.reply(200,(ROOT/name).read_bytes(),kind+"; charset=utf-8")
            if re.fullmatch(r"/media/[a-zA-Z0-9_-]+-[a-f0-9]{24}\.(jpg|png|webp|mp4|webm)",path):
                return self.reply(200,DB.download("yd-private",path[1:]),media_type(path))
            if path=="/api/task-review": return self.reply(200,{"shares":DB.rows("yd_share_requests","created_at.desc,id"),"referrals":DB.rows("yd_referrals","created_at.desc,id"),"donations":DB.rows("yd_donations","created_at.desc,id"),"readers":DB.readers()})
            if path=="/api/views": return self.reply(200,{"views":DB.call("/rest/v1/yd_story_views?select=story_id,views")})
            if path=="/api/readers": return self.reply(200,{"readers":DB.readers(),"wallets":DB.rows("yd_wallets","user_id")})
            if path=="/api/state":
                user=identity(); _,stories=remote()
                return self.reply(200,{"user":user,"stories":stories,"drafts":read_drafts()})
            return self.reply(404,{"error":"Không tìm thấy."})
        except (Problem,OSError,ValueError,KeyError) as e:
            return self.reply(400,{"error":str(e) if isinstance(e,Problem) else "Không đọc được dữ liệu."})
    def do_POST(self):
        origin=f"http://127.0.0.1:{self.server.server_port}"
        if not self.authorized() or self.headers.get("Origin")!=origin or self.headers.get("Content-Type","").split(";")[0]!="application/json":
            return self.reply(403,{"error":"Phiên làm việc không hợp lệ."})
        try:
            length=int(self.headers.get("Content-Length","0"))
            if not 0<length<=MAX_BODY: raise Problem("Dữ liệu quá lớn hoặc không hợp lệ.")
            payload=json.loads(self.rfile.read(length))
            if not isinstance(payload,dict): raise Problem("Dữ liệu không hợp lệ.")
            if self.path=="/api/save": result=save(payload)
            elif self.path=="/api/publish": result=publish(payload)
            elif self.path=="/api/delete-story": result=delete_story(payload)
            elif self.path=="/api/block-reader":
                if type(payload.get("blocked")) is not bool: raise Problem("Trạng thái không hợp lệ.")
                result=DB.block(payload.get("userId",""),payload["blocked"])
            elif self.path=="/api/set-views":
                sid=valid_id(payload.get("id")); value=payload.get("views")
                if type(value) is not int or not 0<=value<=1000000000: raise Problem("Lượt xem phải là số nguyên từ 0 đến 1 tỷ.")
                result=DB.call("/rest/v1/yd_story_views?on_conflict=story_id","POST",{"story_id":sid,"views":value},{"Prefer":"resolution=merge-duplicates,return=representation"})
                if not isinstance(result,list) or len(result)!=1: raise Problem("Chưa xác nhận được lượt xem.")
                result={"views":result[0]["views"]}
            elif self.path=="/api/grant-coins":
                uid=str(uuid.UUID(payload.get("userId",""))); ref=str(uuid.UUID(payload.get("ref",""))); amount=payload.get("amount"); reason=payload.get("reason","")
                if type(amount) is not int or not 1<=amount<=1000000 or not isinstance(reason,str) or not 1<=len(reason.strip())<=300: raise Problem("Số hoa hoặc lý do không hợp lệ.")
                result={"balance":DB.call("/rest/v1/rpc/yd_coin_grant","POST",{"p_user":uid,"p_amount":amount,"p_reason":reason.strip(),"p_ref":ref})}
            elif self.path=="/api/review-task":
                kind=payload.get("kind"); decision=payload.get("decision"); rid=str(uuid.UUID(payload.get("id","")))
                if kind not in ("share","invite") or decision not in ("approved","rejected"): raise Problem("Yêu cầu duyệt không hợp lệ.")
                result=DB.call("/rest/v1/rpc/yd_task_review","POST",{"p_kind":kind,"p_id":rid,"p_decision":decision})
            elif self.path=="/api/confirm-donation":
                uid=str(uuid.UUID(payload.get("userId",""))); vnd=payload.get("vnd"); ref=payload.get("paymentRef","")
                if type(vnd) is not int or not 1000<=vnd<=500000000 or not isinstance(ref,str) or not 4<=len(ref.strip())<=150 or payload.get("verified") is not True: raise Problem("Chỉ xác nhận giao dịch ngân hàng đã đối chiếu.")
                result=DB.call("/rest/v1/rpc/yd_confirm_donation","POST",{"p_user":uid,"p_vnd":vnd,"p_ref":ref.strip()})
            elif self.path=="/api/backup": result={"path":backup(DB)}
            elif self.path=="/api/discard":
                sid=valid_id(payload.get("id")); drafts=read_drafts(); drafts.pop(sid,None); write_drafts(drafts); result={"ok":True}
            else: return self.reply(404,{"error":"Không tìm thấy."})
            return self.reply(200,result)
        except (Problem,OSError,ValueError,KeyError,TypeError) as e:
            return self.reply(400,{"error":str(e) if isinstance(e,Problem) else "Không hoàn thành thao tác. Kiểm tra dữ liệu và Supabase trước khi thử lại."})

def main():
    global DB
    print("Admin 2.0 thử nghiệm. Chỉ nhập secret key Supabase trên máy tin cậy; không gửi qua chat.")
    if not sys.stdin.isatty(): sys.exit("Hãy mở Start-Admin.cmd trong cửa sổ dòng lệnh.")
    try:
        DB=Client(PROJECT,getpass("Supabase secret key: ").strip())
        remote()
        STORE.mkdir(parents=True,exist_ok=True)
        if not DRAFTS.exists() and (STORE/"drafts.json").is_file():
            shutil.copyfile(STORE/"drafts.json",DRAFTS)
            print("Đã sao chép bản nháp v1 sang drafts-v2.json; giữ nguyên bản gốc.")
    except (Problem,OSError,ValueError,KeyError) as e:
        sys.exit(str(e) if isinstance(e,Problem) else "Không kết nối được Supabase.")
    server=HTTPServer(("127.0.0.1",0),Handler)
    print("Admin riêng tư đang chạy. Đóng cửa sổ này để dừng.")
    print("Bản nháp lưu tại:",DRAFTS)
    webbrowser.open(f"http://127.0.0.1:{server.server_port}/start/{LAUNCH}")
    try: server.serve_forever()
    except KeyboardInterrupt: pass
    finally: server.server_close()

if __name__=="__main__": main()
