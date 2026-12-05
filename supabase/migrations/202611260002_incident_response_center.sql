-- Part 15: per-user security incident records for the SOC workspace.
-- Scope is the signed-in user only. Anonymous visitors use browser-local storage.
-- These tables hold analyst-authored notes only: no credentials, API keys, secrets,
-- malware samples, or evidence files are stored here.

create table if not exists public.security_incidents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  incident_id text not null check (incident_id ~ '^INC-[0-9]{8}-[A-Z0-9]{4}$'),
  title text not null check (char_length(title) between 1 and 180),
  description text not null default '' check (char_length(description) <= 5000),
  category text not null check (category in (
    'Phishing',
    'Malware',
    'Ransomware',
    'Brute Force',
    'Suspicious Login',
    'Account Compromise',
    'Data Exfiltration',
    'Suspicious Network Traffic',
    'Web Application Attack',
    'Vulnerability Exploitation',
    'Other'
  )),
  severity text not null check (severity in ('Critical', 'High', 'Medium', 'Low')),
  status text not null check (status in (
    'New',
    'Investigating',
    'Contained',
    'Eradicated',
    'Recovered',
    'Closed'
  )),
  detection_source text not null default '' check (char_length(detection_source) <= 160),
  affected_assets text[] not null default '{}',
  ips text[] not null default '{}',
  domains text[] not null default '{}',
  urls text[] not null default '{}',
  hashes text[] not null default '{}',
  cves text[] not null default '{}',
  assigned_analyst text not null default '' check (char_length(assigned_analyst) <= 120),
  investigation_notes text not null default '' check (char_length(investigation_notes) <= 6000),
  resolution_summary text not null default '' check (char_length(resolution_summary) <= 6000),
  playbook_id text check (playbook_id in (
    'phishing-email-investigation',
    'malware-infection',
    'ransomware-incident',
    'brute-force-attack',
    'suspicious-login',
    'account-compromise',
    'data-exfiltration',
    'suspicious-network-traffic',
    'web-application-attack',
    'vulnerability-exploitation'
  )),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, incident_id)
);

create table if not exists public.security_incident_timeline (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  incident_id uuid not null references public.security_incidents(id) on delete cascade,
  type text not null check (type in (
    'Creation',
    'Detection',
    'Observation',
    'Investigation',
    'Containment',
    'Recovery',
    'Resolution',
    'Note'
  )),
  note text not null check (char_length(note) between 1 and 4000),
  author text not null default '' check (char_length(author) <= 120),
  occurred_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table if not exists public.security_incident_checklists (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  incident_id uuid not null references public.security_incidents(id) on delete cascade,
  playbook_id text not null check (playbook_id in (
    'phishing-email-investigation',
    'malware-infection',
    'ransomware-incident',
    'brute-force-attack',
    'suspicious-login',
    'account-compromise',
    'data-exfiltration',
    'suspicious-network-traffic',
    'web-application-attack',
    'vulnerability-exploitation'
  )),
  steps jsonb not null check (
    jsonb_typeof(steps) = 'array' and jsonb_array_length(steps) <= 120
  ),
  updated_at timestamptz not null default now(),
  unique (user_id, incident_id, playbook_id)
);

alter table public.security_incidents enable row level security;
alter table public.security_incident_timeline enable row level security;
alter table public.security_incident_checklists enable row level security;

-- Explicitly remove Supabase's permissive default anon grants on these tables.
revoke all on table public.security_incidents from anon;
revoke all on table public.security_incident_timeline from anon;
revoke all on table public.security_incident_checklists from anon;
grant usage on schema public to authenticated;
grant select, insert, update, delete on table public.security_incidents to authenticated;
grant select, insert, update, delete on table public.security_incident_timeline to authenticated;
grant select, insert, update, delete on table public.security_incident_checklists to authenticated;

drop policy if exists "security incidents are user scoped" on public.security_incidents;
drop policy if exists "users insert own security incidents" on public.security_incidents;
drop policy if exists "users update own security incidents" on public.security_incidents;
drop policy if exists "users delete own security incidents" on public.security_incidents;

create policy "security incidents are user scoped"
  on public.security_incidents for select to authenticated
  using (user_id = auth.uid());
create policy "users insert own security incidents"
  on public.security_incidents for insert to authenticated
  with check (user_id = auth.uid());
create policy "users update own security incidents"
  on public.security_incidents for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "users delete own security incidents"
  on public.security_incidents for delete to authenticated
  using (user_id = auth.uid());

drop policy if exists "security incident timeline is user scoped" on public.security_incident_timeline;
drop policy if exists "users insert own incident timeline entries" on public.security_incident_timeline;
drop policy if exists "users update own incident timeline entries" on public.security_incident_timeline;
drop policy if exists "users delete own incident timeline entries" on public.security_incident_timeline;

create policy "security incident timeline is user scoped"
  on public.security_incident_timeline for select to authenticated
  using (user_id = auth.uid());
create policy "users insert own incident timeline entries"
  on public.security_incident_timeline for insert to authenticated
  with check (user_id = auth.uid());
create policy "users update own incident timeline entries"
  on public.security_incident_timeline for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "users delete own incident timeline entries"
  on public.security_incident_timeline for delete to authenticated
  using (user_id = auth.uid());

drop policy if exists "incident checklists are user scoped" on public.security_incident_checklists;
drop policy if exists "users insert own incident checklists" on public.security_incident_checklists;
drop policy if exists "users update own incident checklists" on public.security_incident_checklists;
drop policy if exists "users delete own incident checklists" on public.security_incident_checklists;

create policy "incident checklists are user scoped"
  on public.security_incident_checklists for select to authenticated
  using (user_id = auth.uid());
create policy "users insert own incident checklists"
  on public.security_incident_checklists for insert to authenticated
  with check (user_id = auth.uid());
create policy "users update own incident checklists"
  on public.security_incident_checklists for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "users delete own incident checklists"
  on public.security_incident_checklists for delete to authenticated
  using (user_id = auth.uid());

create index if not exists security_incidents_user_updated_idx
  on public.security_incidents (user_id, updated_at desc);
create index if not exists security_incidents_user_severity_status_idx
  on public.security_incidents (user_id, severity, status);
create index if not exists security_incident_timeline_user_occurred_idx
  on public.security_incident_timeline (user_id, occurred_at desc);
create index if not exists security_incident_timeline_incident_idx
  on public.security_incident_timeline (incident_id, occurred_at desc);
create index if not exists security_incident_checklists_user_updated_idx
  on public.security_incident_checklists (user_id, updated_at desc);
