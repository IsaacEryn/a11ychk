-- ═══════════════════════════════════════════════════════════════
-- 연동 키 — 외부 앱(Jira용 Forge 앱 등)이 오래 쓰는 API 키
-- 실행: Supabase Dashboard → SQL Editor
-- ═══════════════════════════════════════════════════════════════
-- 키 원문은 저장하지 않는다. 발급 때 한 번만 사용자에게 보여 주고, 여기에는 SHA-256 해시(hex)와
-- 화면 표시용 앞부분(key_prefix)만 남긴다. /api/v1/*는 service role로 key_hash를 찾아 소유자를 정한다.
--
-- 사용자 세션(마이페이지)이 이 테이블에 하는 일: 자기 키 목록 보기, 새 키 넣기, 폐기(revoked_at 기록).
-- 삭제는 하지 않는다(폐기 기록을 남긴다). last_used_at은 서버(service role)만 갱신한다.

create table if not exists public.integration_keys (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  key_prefix text not null check (char_length(key_prefix) between 8 and 16),
  key_hash text not null unique check (key_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);

create index if not exists integration_keys_user_idx on public.integration_keys (user_id, created_at desc);

alter table public.integration_keys enable row level security;

-- 본인 행만. 관리자 조회는 열지 않는다(키 해시는 운영 화면에 필요 없다).
create policy "integration_keys_select_own" on public.integration_keys
  for select using ((select auth.uid()) = user_id);
create policy "integration_keys_insert_own" on public.integration_keys
  for insert with check ((select auth.uid()) = user_id);
create policy "integration_keys_update_own" on public.integration_keys
  for update using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- 컬럼 권한 — Supabase 부트스트랩이 authenticated에 테이블 전체 권한을 주므로 좁힌다(0037 선례).
-- insert는 발급 서버 액션이 넣는 네 컬럼만, update는 폐기(revoked_at)만. 해시를 바꿔 다른 키를
-- 끼워 넣거나 last_used_at을 꾸미는 길을 막는다.
revoke all on public.integration_keys from anon, authenticated;
grant select (id, user_id, name, key_prefix, created_at, last_used_at, revoked_at) on public.integration_keys to authenticated;
grant insert (user_id, name, key_prefix, key_hash) on public.integration_keys to authenticated;
grant update (revoked_at) on public.integration_keys to authenticated;

-- 폐기는 되돌릴 수 없다 — 사용자 세션이 revoked_at을 null로 되돌리거나 다른 시각으로 바꾸지 못하게.
-- service role(서버)과 SQL Editor는 통과(운영자가 사고 대응으로 고칠 수 있게).
create or replace function public.integration_keys_guard_revoke()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('anon', 'authenticated') then
    if old.revoked_at is not null and new.revoked_at is distinct from old.revoked_at then
      raise exception 'integration key already revoked' using errcode = '42501';
    end if;
    if old.revoked_at is null and new.revoked_at is not null then
      new.revoked_at := now(); -- 폐기 시각은 서버 시계로
    end if;
  end if;
  return new;
end;
$$;

revoke all on function public.integration_keys_guard_revoke() from public, anon, authenticated;

drop trigger if exists integration_keys_guard_revoke on public.integration_keys;
create trigger integration_keys_guard_revoke
  before update on public.integration_keys
  for each row execute function public.integration_keys_guard_revoke();

comment on table public.integration_keys is '외부 연동 API 키 (원문 미저장, SHA-256 해시만)';

-- ── 적용 확인 ──
-- select grantee, privilege_type, column_name from information_schema.column_privileges
--  where table_schema = 'public' and table_name = 'integration_keys' and grantee = 'authenticated'
--  order by privilege_type, column_name;
--   → INSERT 4줄(key_hash, key_prefix, name, user_id), UPDATE 1줄(revoked_at), SELECT 7줄(key_hash 없음)
