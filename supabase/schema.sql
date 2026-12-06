-- Run once in a NEW dedicated Supabase project. No user-facing direct table access.
begin;
create table public.yd_stories (
 id text primary key check (id ~ '^[A-Za-z0-9_-]{1,100}$'),
 document jsonb not null check (jsonb_typeof(document)='object'),
 updated_at timestamptz not null default now()
);
create table public.yd_readers (
 user_id uuid primary key references auth.users(id) on delete cascade,
 reader_code uuid not null default gen_random_uuid() unique,
 blocked boolean not null default false,
 created_at timestamptz not null default now()
);
create table public.yd_admins (
 user_id uuid primary key references auth.users(id) on delete cascade
);
create table public.yd_unlocks (
 user_id uuid not null references auth.users(id) on delete cascade,
 session_id uuid not null,
 expires_at timestamptz not null,
 primary key(user_id,session_id)
);
create table public.yd_access (
 user_id uuid not null references auth.users(id) on delete cascade,
 at timestamptz not null default now(),
 kind text not null,
 target text not null
);
create index yd_access_user_time on public.yd_access(user_id,at desc);
create table public.yd_favorites (
 user_id uuid not null references auth.users(id) on delete cascade,
 story_id text not null references public.yd_stories(id) on delete cascade,
 primary key(user_id,story_id)
);
create table public.yd_progress (
 user_id uuid not null references auth.users(id) on delete cascade,
 story_id text not null references public.yd_stories(id) on delete cascade,
 chapter integer not null check(chapter between 1 and 100000),
 updated_at timestamptz not null default now(),
 primary key(user_id,story_id)
);
do $$ declare t text; begin
 foreach t in array array['yd_stories','yd_readers','yd_admins','yd_unlocks','yd_access','yd_favorites','yd_progress'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from public, anon, authenticated',t);
 execute format('grant select,insert,update,delete on public.%I to service_role',t);
 end loop;
end $$;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values ('yd-private','yd-private',false,20971520,array['image/jpeg','image/png','image/webp','video/mp4','video/webm']),
 ('yd-covers','yd-covers',true,2097152,array['image/jpeg','image/png','image/webp'])
 on conflict(id) do nothing;
-- No storage.objects policies are added; only server-side privileged operations.
create function public.yd_catalog() returns jsonb language sql stable security invoker set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object(
 'id',id,'title',document->>'title','author',document->>'author','cover',document->>'cover',
 'genres',coalesce(document->'genres','[]'::jsonb),'status',document->>'status','demo',coalesce(document->'demo','false'::jsonb),
 'chapterCount',jsonb_array_length(coalesce(document->'chapters','[]'::jsonb))
 ) order by updated_at desc),'[]'::jsonb) from public.yd_stories;
$$;
-- Atomic per-account limits; all successful content requests count, including refreshes.
-- Separate lower-cost limits for verification and detail. Fail closed on missing unlock.
create function public.yd_guard(p_user uuid,p_session uuid,p_kind text,p_target text) returns text
language plpgsql security invoker set search_path='' as $$
declare b boolean; n1 bigint; n2 bigint; begin
 perform pg_advisory_xact_lock(hashtextextended(p_user::text,0));
 insert into public.yd_readers(user_id) values(p_user) on conflict do nothing;
 select blocked into b from public.yd_readers where user_id=p_user;
 if b then return 'blocked'; end if;
 if p_kind not in ('verify','detail','chapter','state','favorite','progress') then return 'invalid'; end if;
 if p_kind in ('detail','chapter','favorite','progress') and not exists
 (select 1 from public.yd_unlocks where user_id=p_user and session_id=p_session and expires_at>now())
 then return 'captcha'; end if;
 delete from public.yd_access where user_id=p_user and at < now()-interval '1 hour';
 select count(*) filter(where at>now()-interval '1 minute'),count(*) into n1,n2
 from public.yd_access where user_id=p_user and kind=p_kind;
 if n1 >= case p_kind when 'verify' then 5 when 'chapter' then 10 when 'detail' then 15 else 30 end
 or n2 >= case p_kind when 'verify' then 20 when 'chapter' then 80 when 'detail' then 120 else 300 end then return 'rate'; end if;
 insert into public.yd_access(user_id,kind,target) values(p_user,p_kind,left(p_target,120));
 return 'ok';
end $$;
revoke all on function public.yd_catalog() from public,anon,authenticated;
revoke all on function public.yd_guard(uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.yd_catalog() to service_role;
grant execute on function public.yd_guard(uuid,uuid,text,text) to service_role;
commit;
