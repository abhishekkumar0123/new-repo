-- Part 14: per-user compliance self-assessment records.
-- Scope is the signed-in user only. Anonymous visitors use browser-local storage.
-- These tables never store credentials, secrets, or official audit evidence files.

create table public.compliance_assessments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  framework_id text not null check (framework_id in (
    'nist-csf-2-0',
    'cis-controls-v8',
    'iso-27001-2022',
    'owasp-top-10-2025',
    'soc-2-tsc-2017-2022',
    'pci-dss-4-0-1',
    'mitre-attack-v20-1'
  )),
  control_id text not null check (char_length(control_id) between 1 and 80),
  control_name text not null check (char_length(control_name) between 1 and 160),
  control_summary text not null default '' check (char_length(control_summary) <= 600),
  status text not null check (status in (
    'Not Assessed',
    'Compliant',
    'Partially Compliant',
    'Non-Compliant',
    'Not Applicable'
  )),
  evidence_notes text not null default '' check (char_length(evidence_notes) <= 4000),
  owner text not null default '' check (char_length(owner) <= 120),
  last_reviewed date,
  remediation_notes text not null default '' check (char_length(remediation_notes) <= 4000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, framework_id, control_id)
);

create table public.compliance_remediations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  framework_id text not null check (framework_id in (
    'nist-csf-2-0',
    'cis-controls-v8',
    'iso-27001-2022',
    'owasp-top-10-2025',
    'soc-2-tsc-2017-2022',
    'pci-dss-4-0-1',
    'mitre-attack-v20-1'
  )),
  control_id text not null check (char_length(control_id) between 1 and 80),
  finding_title text not null check (char_length(finding_title) between 1 and 180),
  priority text not null check (priority in ('Critical', 'High', 'Medium', 'Low')),
  description text not null default '' check (char_length(description) <= 3000),
  action text not null default '' check (char_length(action) <= 3000),
  owner text not null default '' check (char_length(owner) <= 120),
  due_date date,
  status text not null check (status in ('Open', 'In Progress', 'Blocked', 'Done')),
  completion_notes text not null default '' check (char_length(completion_notes) <= 3000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.compliance_snapshots (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  label text not null check (char_length(label) between 1 and 180),
  created_at timestamptz not null default now(),
  payload jsonb not null check (jsonb_typeof(payload) = 'object')
);

alter table public.compliance_assessments enable row level security;
alter table public.compliance_remediations enable row level security;
alter table public.compliance_snapshots enable row level security;

-- Explicitly remove Supabase's permissive default anon grants on these tables.
revoke all on table public.compliance_assessments from anon;
revoke all on table public.compliance_remediations from anon;
revoke all on table public.compliance_snapshots from anon;
grant usage on schema public to authenticated;
grant select, insert, update, delete on table public.compliance_assessments to authenticated;
grant select, insert, update, delete on table public.compliance_remediations to authenticated;
grant select, insert, update, delete on table public.compliance_snapshots to authenticated;

create policy "compliance assessments are user scoped"
  on public.compliance_assessments for select to authenticated
  using (user_id = auth.uid());
create policy "users insert own compliance assessments"
  on public.compliance_assessments for insert to authenticated
  with check (user_id = auth.uid());
create policy "users update own compliance assessments"
  on public.compliance_assessments for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "users delete own compliance assessments"
  on public.compliance_assessments for delete to authenticated
  using (user_id = auth.uid());

create policy "compliance remediations are user scoped"
  on public.compliance_remediations for select to authenticated
  using (user_id = auth.uid());
create policy "users insert own compliance remediations"
  on public.compliance_remediations for insert to authenticated
  with check (user_id = auth.uid());
create policy "users update own compliance remediations"
  on public.compliance_remediations for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "users delete own compliance remediations"
  on public.compliance_remediations for delete to authenticated
  using (user_id = auth.uid());

create policy "compliance snapshots are user scoped"
  on public.compliance_snapshots for select to authenticated
  using (user_id = auth.uid());
create policy "users insert own compliance snapshots"
  on public.compliance_snapshots for insert to authenticated
  with check (user_id = auth.uid());
create policy "users update own compliance snapshots"
  on public.compliance_snapshots for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "users delete own compliance snapshots"
  on public.compliance_snapshots for delete to authenticated
  using (user_id = auth.uid());

create index compliance_assessments_user_updated_idx
  on public.compliance_assessments (user_id, updated_at desc);
create index compliance_remediations_user_updated_idx
  on public.compliance_remediations (user_id, updated_at desc);
create index compliance_snapshots_user_created_idx
  on public.compliance_snapshots (user_id, created_at desc);
