-- Part 20: per-user security learning progress.
-- Scope is the signed-in user only. Anonymous visitors use browser-local storage.
-- The payload contains self-authored study progress only: no credentials, exam
-- results, academic records, cloud secrets, or proof of certification.

create or replace function public.learning_hub_payload_is_valid(payload jsonb)
returns boolean
language plpgsql
immutable
as $$
declare
  valid_path_ids constant text[] := array[
    'security-foundations', 'linux-fundamentals', 'networking-essentials',
    'web-application-security', 'cloud-security-fundamentals', 'soc-blue-team',
    'digital-forensics', 'incident-response', 'offensive-security-basics',
    'detection-engineering', 'grc-and-risk'
  ];
  item jsonb;
  plan jsonb;
  task jsonb;
  step jsonb;
  answer record;
begin
  if payload is null or jsonb_typeof(payload) <> 'object' then
    return false;
  end if;
  if (select count(*) from jsonb_object_keys(payload)) <> 6 then
    return false;
  end if;
  if not (payload ?& array[
    'lessonProgress', 'quizAttempts', 'labProgress',
    'planners', 'goals', 'activityDates'
  ]) then
    return false;
  end if;

  if jsonb_typeof(payload -> 'lessonProgress') <> 'array'
    or jsonb_typeof(payload -> 'quizAttempts') <> 'array'
    or jsonb_typeof(payload -> 'labProgress') <> 'array'
    or jsonb_typeof(payload -> 'planners') <> 'array'
    or jsonb_typeof(payload -> 'goals') <> 'array'
    or jsonb_typeof(payload -> 'activityDates') <> 'array' then
    return false;
  end if;
  if jsonb_array_length(payload -> 'lessonProgress') > 200
    or jsonb_array_length(payload -> 'quizAttempts') > 500
    or jsonb_array_length(payload -> 'labProgress') > 100
    or jsonb_array_length(payload -> 'planners') > 20
    or jsonb_array_length(payload -> 'goals') > 100
    or jsonb_array_length(payload -> 'activityDates') > 400 then
    return false;
  end if;

  for item in select value from jsonb_array_elements(payload -> 'lessonProgress')
  loop
    if jsonb_typeof(item) <> 'object'
      or not (item ?& array['lessonId', 'completed', 'notes', 'completedAt']) then
      return false;
    end if;
    if jsonb_typeof(item -> 'lessonId') <> 'string'
      or char_length(item ->> 'lessonId') not between 1 and 160
      or jsonb_typeof(item -> 'completed') <> 'boolean'
      or jsonb_typeof(item -> 'notes') <> 'string'
      or char_length(item ->> 'notes') > 3000
      or jsonb_typeof(item -> 'completedAt') <> 'string'
      or char_length(item ->> 'completedAt') > 60 then
      return false;
    end if;
    if item ->> 'completedAt' <> ''
      and item ->> 'completedAt' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9:.+-]+Z?$' then
      return false;
    end if;
  end loop;

  for item in select value from jsonb_array_elements(payload -> 'quizAttempts')
  loop
    if jsonb_typeof(item) <> 'object'
      or not (item ?& array[
        'id', 'topicId', 'pathId', 'difficulty', 'answers',
        'correct', 'total', 'score', 'completedAt'
      ]) then
      return false;
    end if;
    if jsonb_typeof(item -> 'id') <> 'string'
      or char_length(item ->> 'id') not between 1 and 120
      or jsonb_typeof(item -> 'topicId') <> 'string'
      or char_length(item ->> 'topicId') not between 1 and 80
      or not (item ->> 'pathId' = any(valid_path_ids))
      or item ->> 'difficulty' not in ('Beginner', 'Intermediate', 'Advanced', 'Mixed')
      or jsonb_typeof(item -> 'answers') <> 'object' then
      return false;
    end if;
    for answer in select key, value from jsonb_each(item -> 'answers')
    loop
      if jsonb_typeof(answer.value) <> 'string' then
        return false;
      end if;
    end loop;
    if jsonb_typeof(item -> 'correct') <> 'number'
      or jsonb_typeof(item -> 'total') <> 'number'
      or jsonb_typeof(item -> 'score') <> 'number' then
      return false;
    end if;
    if (item ->> 'correct')::numeric < 0
      or (item ->> 'correct')::numeric <> floor((item ->> 'correct')::numeric)
      or (item ->> 'total')::numeric < 0
      or (item ->> 'total')::numeric <> floor((item ->> 'total')::numeric)
      or (item ->> 'score')::numeric not between 0 and 100
      or jsonb_typeof(item -> 'completedAt') <> 'string'
      or char_length(item ->> 'completedAt') not between 1 and 60 then
      return false;
    end if;
  end loop;

  for item in select value from jsonb_array_elements(payload -> 'labProgress')
  loop
    if jsonb_typeof(item) <> 'object'
      or not (item ?& array['labId', 'completedSteps', 'notes', 'completedAt']) then
      return false;
    end if;
    if jsonb_typeof(item -> 'completedSteps') <> 'array' then
      return false;
    end if;
    if jsonb_array_length(item -> 'completedSteps') > 40 then
      return false;
    end if;
    if jsonb_typeof(item -> 'labId') <> 'string'
      or char_length(item ->> 'labId') not between 1 and 120
      or jsonb_typeof(item -> 'notes') <> 'string'
      or char_length(item ->> 'notes') > 3000
      or jsonb_typeof(item -> 'completedAt') <> 'string'
      or char_length(item ->> 'completedAt') > 60 then
      return false;
    end if;
    for step in select value from jsonb_array_elements(item -> 'completedSteps')
    loop
      if jsonb_typeof(step) <> 'string'
        or char_length(step #>> '{}') not between 1 and 160 then
        return false;
      end if;
    end loop;
    if item ->> 'completedAt' <> ''
      and item ->> 'completedAt' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9:.+-]+Z?$' then
      return false;
    end if;
  end loop;

  for plan in select value from jsonb_array_elements(payload -> 'planners')
  loop
    if jsonb_typeof(plan) <> 'object'
      or not (plan ?& array['id', 'label', 'createdAt', 'hoursPerWeek', 'weeks', 'tasks']) then
      return false;
    end if;
    if jsonb_typeof(plan -> 'id') <> 'string'
      or char_length(plan ->> 'id') not between 1 and 120
      or jsonb_typeof(plan -> 'label') <> 'string'
      or char_length(plan ->> 'label') not between 1 and 180
      or jsonb_typeof(plan -> 'createdAt') <> 'string'
      or char_length(plan ->> 'createdAt') not between 1 and 60
      or jsonb_typeof(plan -> 'hoursPerWeek') <> 'number'
      or jsonb_typeof(plan -> 'weeks') <> 'number'
      or jsonb_typeof(plan -> 'tasks') <> 'array' then
      return false;
    end if;
    if (plan ->> 'hoursPerWeek')::numeric not between 1 and 80
      or (plan ->> 'weeks')::numeric not between 1 and 104
      or (plan ->> 'weeks')::numeric <> floor((plan ->> 'weeks')::numeric)
      or jsonb_array_length(plan -> 'tasks') > 500 then
      return false;
    end if;

    for task in select value from jsonb_array_elements(plan -> 'tasks')
    loop
      if jsonb_typeof(task) <> 'object'
        or not (task ?& array[
          'id', 'title', 'type', 'pathId', 'certificationId',
          'dueDate', 'minutes', 'completed', 'completedAt'
        ]) then
        return false;
      end if;
      if jsonb_typeof(task -> 'id') <> 'string'
        or char_length(task ->> 'id') not between 1 and 120
        or jsonb_typeof(task -> 'title') <> 'string'
        or char_length(task ->> 'title') not between 1 and 240
        or task ->> 'type' not in ('lesson', 'quiz', 'lab', 'review')
        or not (
          task ->> 'pathId' = '' or task ->> 'pathId' = any(valid_path_ids)
        )
        or jsonb_typeof(task -> 'certificationId') <> 'string'
        or char_length(task ->> 'certificationId') > 120
        or jsonb_typeof(task -> 'dueDate') <> 'string'
        or (
          task ->> 'dueDate' <> ''
          and task ->> 'dueDate' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
        )
        or jsonb_typeof(task -> 'minutes') <> 'number'
        or jsonb_typeof(task -> 'completed') <> 'boolean'
        or jsonb_typeof(task -> 'completedAt') <> 'string'
        or char_length(task ->> 'completedAt') > 60 then
        return false;
      end if;
      if (task ->> 'minutes')::numeric not between 5 and 1440
        or (task ->> 'minutes')::numeric <> floor((task ->> 'minutes')::numeric) then
        return false;
      end if;
      if task ->> 'completedAt' <> ''
        and task ->> 'completedAt' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9:.+-]+Z?$' then
        return false;
      end if;
    end loop;
  end loop;

  for item in select value from jsonb_array_elements(payload -> 'goals')
  loop
    if jsonb_typeof(item) <> 'object'
      or not (item ?& array['id', 'text', 'targetDate', 'completed']) then
      return false;
    end if;
    if jsonb_typeof(item -> 'id') <> 'string'
      or char_length(item ->> 'id') not between 1 and 120
      or jsonb_typeof(item -> 'text') <> 'string'
      or char_length(item ->> 'text') not between 1 and 240
      or jsonb_typeof(item -> 'targetDate') <> 'string'
      or (
        item ->> 'targetDate' <> ''
        and item ->> 'targetDate' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
      )
      or jsonb_typeof(item -> 'completed') <> 'boolean' then
      return false;
    end if;
  end loop;

  for item in select value from jsonb_array_elements(payload -> 'activityDates')
  loop
    if jsonb_typeof(item) <> 'string'
      or item #>> '{}' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
      return false;
    end if;
  end loop;

  return true;
end;
$$;

create table public.learning_hub_state (
  id uuid primary key default auth.uid(),
  user_id uuid not null unique default auth.uid()
    references auth.users(id) on delete cascade,
  payload jsonb not null check (public.learning_hub_payload_is_valid(payload)),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.learning_hub_state enable row level security;

-- Explicitly remove Supabase's permissive default anon grants on this table.
revoke all on table public.learning_hub_state from anon;
revoke all on function public.learning_hub_payload_is_valid(jsonb) from public;
grant usage on schema public to authenticated;
grant execute on function public.learning_hub_payload_is_valid(jsonb) to authenticated;
grant select, insert, update, delete on table public.learning_hub_state to authenticated;

create policy "learning hub state is user scoped"
  on public.learning_hub_state for select to authenticated
  using (user_id = auth.uid());
create policy "users insert own learning hub state"
  on public.learning_hub_state for insert to authenticated
  with check (user_id = auth.uid());
create policy "users update own learning hub state"
  on public.learning_hub_state for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "users delete own learning hub state"
  on public.learning_hub_state for delete to authenticated
  using (user_id = auth.uid());
