-- ═══════════════════════════════════════════════════════════════
-- 재검사 데모 슬롯 — /en/demo/forge/{slot} 페이지의 "고침" 상태
-- 실행: Supabase Dashboard → SQL Editor
-- ═══════════════════════════════════════════════════════════════
-- 심사자(해커톤)가 공개 URL을 검사해 Jira 이슈를 만든 뒤, 같은 URL을 다시 검사했을 때 이슈가 닫히는 것을
-- 보여 주는 데모용이다. 슬롯 하나가 한 심사자의 페이지 하나이고, 행이 있고 아직 만료 전이면 "고침" 상태,
-- 없거나 만료되면 "오류" 상태다(되돌리기 = 행 삭제).
--
-- 서버(service role)만 읽고 쓴다. RLS는 켜고 정책은 두지 않아 anon·authenticated는 아무것도 못 한다.
-- 만료는 읽을 때 updated_at으로 판정하고, 낡은 행은 쓰기 때마다 지운다(크론 없음).

create table if not exists public.demo_slots (
  slot text primary key check (slot ~ '^[0-9a-f]{16}$'),
  updated_at timestamptz not null default now()
);

create index if not exists demo_slots_updated_at_idx on public.demo_slots (updated_at);

alter table public.demo_slots enable row level security;
revoke all on public.demo_slots from anon, authenticated;

comment on table public.demo_slots is '재검사 데모 슬롯(행 있음+24시간 이내 = 고침 상태). service role 전용';

-- ── 적용 확인 ──
-- select relrowsecurity from pg_class where oid = 'public.demo_slots'::regclass;           → true
-- select count(*) from pg_policies where tablename = 'demo_slots';                         → 0
-- select grantee from information_schema.role_table_grants
--  where table_schema = 'public' and table_name = 'demo_slots' and grantee in ('anon','authenticated');  → 0줄
