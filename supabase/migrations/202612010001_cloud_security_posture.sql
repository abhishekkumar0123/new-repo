-- Part 19: offline cloud configuration review workspace.
-- Scope is the signed-in user only. Anonymous visitors use browser-local storage.
-- This migration stores structured finding metadata and run summaries only.
-- Raw uploaded configuration, credentials, API keys, and cloud API responses
-- are never written to these tables.

create table public.cloud_posture_findings (
  id text primary key check (char_length(id) between 1 and 240),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  rule_id text not null check (char_length(rule_id) between 1 and 80),
  title text not null check (char_length(title) between 1 and 180),
  resource_name text not null check (char_length(resource_name) between 1 and 240),
  provider text not null check (provider in ('AWS', 'Azure', 'GCP')),
  category text not null check (category in (
    'Public Access',
    'IAM & Permissions',
    'Excessive Permissions',
    'Encryption',
    'Logging & Monitoring',
    'Network Security',
    'Weak Configuration'
  )),
  severity text not null check (severity in ('Critical', 'High', 'Medium', 'Low', 'Info')),
  evidence text not null default '' check (char_length(evidence) <= 2000),
  explanation text not null default '' check (char_length(explanation) <= 2000),
  remediation text not null default '' check (char_length(remediation) <= 2000),
  references jsonb not null default '[]'::jsonb check (jsonb_typeof(references) = 'array'),
  mappings jsonb not null default '[]'::jsonb check (jsonb_typeof(mappings) = 'array'),
  source_path text not null default '' check (char_length(source_path) <= 240),
  detected_at timestamptz not null default now(),
  status text not null default 'Open' check (status in (
    'Open',
    'In Progress',
    'Resolved',
    'Accepted Risk'
  )),
  owner text not null default '' check (char_length(owner) <= 120),
  notes text not null default '' check (char_length(notes) <= 3000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.cloud_posture_runs (
  id text primary key check (char_length(id) between 1 and 120),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  label text not null check (char_length(label) between 1 and 180),
  source_type text not null check (source_type in ('File upload', 'Pasted JSON', 'Example')),
  resource_count integer not null default 0 check (resource_count >= 0),
  finding_count integer not null default 0 check (finding_count >= 0),
  critical_count integer not null default 0 check (critical_count >= 0),
  high_count integer not null default 0 check (high_count >= 0),
  created_at timestamptz not null default now()
);

alter table public.cloud_posture_findings enable row level security;
alter table public.cloud_posture_runs enable row level security;

-- Explicitly remove Supabase's permissive default anon grants on these tables.
revoke all on table public.cloud_posture_findings from anon;
revoke all on table public.cloud_posture_runs from anon;
grant usage on schema public to authenticated;
grant select, insert, update, delete on table public.cloud_posture_findings to authenticated;
grant select, insert, update, delete on table public.cloud_posture_runs to authenticated;

create policy "cloud posture findings are user scoped"
  on public.cloud_posture_findings for select to authenticated
  using (user_id = auth.uid());
create policy "users insert own cloud posture findings"
  on public.cloud_posture_findings for insert to authenticated
  with check (user_id = auth.uid());
create policy "users update own cloud posture findings"
  on public.cloud_posture_findings for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "users delete own cloud posture findings"
  on public.cloud_posture_findings for delete to authenticated
  using (user_id = auth.uid());

create policy "cloud posture runs are user scoped"
  on public.cloud_posture_runs for select to authenticated
  using (user_id = auth.uid());
create policy "users insert own cloud posture runs"
  on public.cloud_posture_runs for insert to authenticated
  with check (user_id = auth.uid());
create policy "users update own cloud posture runs"
  on public.cloud_posture_runs for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "users delete own cloud posture runs"
  on public.cloud_posture_runs for delete to authenticated
  using (user_id = auth.uid());

create index cloud_posture_findings_user_severity_idx
  on public.cloud_posture_findings (user_id, severity, updated_at desc);
create index cloud_posture_findings_user_resource_idx
  on public.cloud_posture_findings (user_id, resource_name);
create index cloud_posture_runs_user_created_idx
  on public.cloud_posture_runs (user_id, created_at desc);
