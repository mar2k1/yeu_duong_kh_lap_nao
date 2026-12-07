#!/usr/bin/env python3
"""Staging-only local maintenance for YD 2.0. No secret is written to disk."""
import base64
import getpass
import json
import os
import re
import sys
import uuid
import zipfile
from datetime import datetime, timezone
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import quote, urlencode, urlsplit
from urllib.request import Request, build_opener, HTTPRedirectHandler

class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None

class Problem(Exception):
    pass

class Client:
    def __init__(self, url, key):
        self.url = url.rstrip("/")
        if not re.fullmatch(r"https://[a-z0-9]+\.supabase\.co", self.url):
            raise Problem("URL project không hợp lệ.")
        self.headers = {"apikey": key, "Accept": "application/json"}
        if not key.startswith("sb_secret_"):
            try:
                payload = key.split(".")[1]
                role = json.loads(base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4)))["role"]
                if role != "service_role":
                    raise ValueError()
            except (ValueError, IndexError, KeyError, TypeError):
                raise Problem("Cần secret key dành riêng cho máy quản trị, không phải publishable key.")
            self.headers["Authorization"] = "Bearer " + key
        self.opener = build_opener(NoRedirect())

    def call(self, path, method="GET", data=None, extra=None, raw=False):
        headers = {**self.headers, **(extra or {})}
        body = None
        if isinstance(data, bytes):
            body = data
        elif data is not None:
            body = json.dumps(data, ensure_ascii=False).encode("utf-8")
            headers["Content-Type"] = "application/json"
        try:
            with self.opener.open(Request(self.url + path, data=body, headers=headers, method=method), timeout=90) as r:
                value = r.read(26 * 1024 * 1024 + 1)
                if len(value) > 26 * 1024 * 1024:
                    raise Problem("Phản hồi quá lớn, dừng để bảo vệ bộ nhớ.")
                return value if raw else (json.loads(value) if value else None)
        except HTTPError as e:
            raise Problem("Supabase trả HTTP " + str(e.code) + ". Không ghi log nội dung hoặc khóa bí mật.") from None
        except URLError:
            raise Problem("Không kết nối được Supabase.") from None

    def rows(self, table, order):
        allowed = {"yd_stories", "yd_readers", "yd_favorites", "yd_progress", "yd_admins","yd_wallets","yd_coin_ledger","yd_chapter_grants","yd_story_views","yd_view_dedup","yd_share_requests","yd_referrals","yd_invite_codes","yd_invite_attempts","yd_donations"}
        if table not in allowed:
            raise Problem("Bảng không được hỗ trợ.")
        rows = []
        offset = 0
        while True:
            q = urlencode({"select": "*", "order": order, "limit": 100, "offset": offset})
            page = self.call("/rest/v1/" + table + "?" + q)
            if not isinstance(page, list):
                raise Problem("Dữ liệu bảng không hợp lệ.")
            rows.extend(page)
            if len(page) < 100:
                return rows
            offset += len(page)

    def users(self):
        users = []
        page = 1
        while True:
            result = self.call("/auth/v1/admin/users?" + urlencode({"page": page, "per_page": 100}))
            batch = result.get("users")
            if not isinstance(batch, list):
                raise Problem("Không đọc được danh sách Auth.")
            users.extend({k: u.get(k) for k in ("id", "email", "created_at", "last_sign_in_at")} for u in batch)
            if len(batch) < 100:
                return users
            page += 1

    def readers(self):
        profiles = {r["user_id"]: r for r in self.rows("yd_readers", "user_id")}
        return [{**u, "reader_code": profiles.get(u["id"], {}).get("reader_code"),
                 "blocked": profiles.get(u["id"], {}).get("blocked", False)}
                for u in self.users()]

    def block(self, user_id, value):
        user_id = str(uuid.UUID(user_id))
        users = self.users()
        if not any(u["id"] == user_id for u in users):
            raise Problem("Không tìm thấy tài khoản.")
        self.call("/rest/v1/yd_readers?on_conflict=user_id", "POST",
                  {"user_id": user_id, "blocked": bool(value)},
                  {"Prefer": "resolution=merge-duplicates,return=minimal"})
        if value:
            self.call("/rest/v1/yd_unlocks?user_id=eq." + quote(user_id), "DELETE")
        rows = self.call("/rest/v1/yd_readers?select=user_id,blocked&user_id=eq." + quote(user_id))
        if len(rows) != 1 or rows[0]["blocked"] != value:
            raise Problem("Không xác nhận được trạng thái tài khoản.")
        return rows[0]

    def download(self, bucket, path):
        if bucket not in ("yd-private", "yd-covers") or not re.fullmatch(r"(?:media|covers)/[A-Za-z0-9_.-]+", path):
            raise Problem("Đường dẫn media không hợp lệ.")
        return self.call("/storage/v1/object/authenticated/" + bucket + "/" + quote(path, safe="/"), raw=True)

def backup(client):
    # This is an application-level export, not a point-in-time database dump.
    stamp = datetime.now(timezone.utc).strftime("%Y%m%d-%H%M%SZ")
    store = Path(os.environ.get("LOCALAPPDATA", str(Path.home()/".local"/"share"))) / "YeuDuongAdmin"
    out = store / "backups"
    out.mkdir(parents=True, exist_ok=True, mode=0o700)
    final = out / ("yd-v2-" + stamp + "-" + uuid.uuid4().hex[:8] + ".zip")
    tables = {}
    for table, order in [("yd_stories","id"),("yd_readers","user_id"),("yd_favorites","user_id,story_id"),
                         ("yd_progress","user_id,story_id"),("yd_admins","user_id"),("yd_wallets","user_id"),("yd_coin_ledger","id"),("yd_chapter_grants","user_id,story_id,chapter"),("yd_story_views","story_id"),("yd_view_dedup","story_id,user_id"),("yd_share_requests","id"),("yd_referrals","id"),("yd_invite_codes","user_id"),("yd_invite_attempts","user_id,day"),("yd_donations","id")]:
        tables[table] = client.rows(table, order)
    accounts = client.users()
    media = set()
    for row in tables["yd_stories"]:
        s = row["document"]
        for rich in [s.get("descriptionRich") or {}, *s.get("chapters", [])]:
            for item in rich.get("media", []):
                if item.get("src"):
                    media.add(("yd-private", item["src"]))
        cover = s.get("cover", "")
        prefix = client.url + "/storage/v1/object/public/yd-covers/"
        if isinstance(cover, str) and cover.startswith(prefix):
            media.add(("yd-covers", cover[len(prefix):]))
    tmp = final.with_suffix(".partial")
    try:
        with tmp.open("xb") as f, zipfile.ZipFile(f,"w",zipfile.ZIP_DEFLATED) as z:
            z.writestr("database.json",json.dumps(tables,ensure_ascii=False,indent=2))
            z.writestr("accounts-metadata.json",json.dumps(accounts,ensure_ascii=False,indent=2))
            z.writestr("manifest.json",json.dumps({"created_utc":stamp,"project":client.url,
                "media_count":len(media),"limitations":"Logical export, no Auth secrets, no full DB snapshot, no external URL media, no restore automation."},indent=2))
            for bucket,path in sorted(media):
                z.writestr("storage/"+bucket+"/"+path,client.download(bucket,path))
            for name in ("drafts.json","drafts-v2.json"):
                drafts = store / name
                if drafts.is_file():
                    z.write(drafts,"local/"+name)
        with zipfile.ZipFile(tmp,"r") as z:
            if z.testzip():
                raise Problem("Kiểm tra ZIP thất bại.")
        tmp.rename(final)
    except Exception:
        tmp.unlink(missing_ok=True)
        raise
    print("Đã xuất bản sao lưu:",final)
    print("ZIP chứa dữ liệu riêng tư, không mã hóa. Không chia sẻ hoặc đồng bộ công khai.")
    return str(final)

def main():
    print("YD 2.0 — Công cụ bảo trì cục bộ (staging; chưa dùng cho website 1.x)")
    url = input("Project URL Supabase: ").strip()
    key = getpass.getpass("Secret key (chỉ nhập trên máy này, không hiển thị): ").strip()
    client = Client(url,key)
    del key
    # A read-only request validates privileged access and the installed schema.
    client.rows("yd_readers","user_id")
    while True:
        print("\n1. Danh sách độc giả\n2. Khóa/mở khóa tài khoản\n3. Xuất bản sao lưu ZIP\n0. Thoát")
        choice = input("Chọn: ").strip()
        try:
            if choice == "0":
                return
            if choice == "1":
                for u in client.readers():
                    print(json.dumps(u,ensure_ascii=False))
            elif choice == "2":
                uid = str(uuid.UUID(input("User ID: ").strip()))
                action = input("Nhập KHOA hoặc MO: ").strip()
                if action not in ("KHOA","MO"):
                    continue
                if input("Nhập XAC NHAN để tiếp tục: ").strip() != "XAC NHAN":
                    continue
                print("Trạng thái đã xác minh:",client.block(uid,action=="KHOA"))
                print("Liên kết media đã ký trước đó vẫn có thể hoạt động tới khi hết hạn.")
            elif choice == "3":
                backup(client)
        except (Problem, ValueError, OSError, KeyError) as e:
            print(str(e) if isinstance(e,Problem) else "Thao tác thất bại; kiểm tra dữ liệu và quyền.")
if __name__ == "__main__":
    try:
        main()
    except (Problem, KeyboardInterrupt, EOFError, OSError, ValueError, KeyError) as e:
        print(str(e) if isinstance(e,Problem) else "Đã dừng hoặc không kết nối được.")
        sys.exit(1)
