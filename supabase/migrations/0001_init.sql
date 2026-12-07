-- CODEFORENSIC AI: schema, Row Level Security, private storage bucket.
-- One shared Postgres database; isolation is enforced by RLS (user_id = auth.uid()).

create extension if not exists "pgcrypto";

-- ---------- profiles ----------
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  display_name text,
  created_at timestamptz not null default now()
);

create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, display_name)
  values (new.id, new.email, split_part(new.email, '@', 1));
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- projects ----------
create table public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  description text,
  language_summary jsonb not null default '{}'::jsonb,
  status text not null default 'created' check (status in ('created','scanning','scanned','failed')),
  retention_policy text not null default 'keep' check (retention_policy in ('keep','24h','7d','30d')),
  delete_source_after_scan boolean not null default false,
  source_available boolean not null default false,
  source_size bigint not null default 0,
  delete_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index projects_user_idx on public.projects(user_id);
create index projects_delete_at_idx on public.projects(delete_at) where delete_at is not null;

-- ---------- scans ----------
create table public.scans (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  status text not null default 'running' check (status in ('running','completed','failed')),
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  files_scanned int not null default 0,
  findings_count int not null default 0,
  high_count int not null default 0,
  medium_count int not null default 0,
  low_count int not null default 0,
  languages jsonb not null default '{}'::jsonb,
  skipped jsonb not null default '{}'::jsonb,
  architecture jsonb not null default '[]'::jsonb,
  limited_analysis jsonb not null default '[]'::jsonb,
  error_message text,
  created_at timestamptz not null default now()
);
create index scans_project_idx on public.scans(project_id, created_at desc);

-- ---------- project_files (per scan) ----------
create table public.project_files (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  scan_id uuid not null references public.scans(id) on delete cascade,
  file_name text not null,
  relative_path text not null,
  language text not null,
  file_size int not null default 0,
  storage_path text,
  created_at timestamptz not null default now()
);
create index project_files_scan_idx on public.project_files(scan_id);
create index project_files_project_idx on public.project_files(project_id);

-- ---------- findings ----------
create table public.findings (
  id uuid primary key default gen_random_uuid(),
  scan_id uuid not null references public.scans(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  file_id uuid references public.project_files(id) on delete set null,
  rule_id text not null,
  category text not null,
  severity text not null check (severity in ('HIGH','MEDIUM','LOW')),
  confidence text not null check (confidence in ('HIGH','MEDIUM','LOW')),
  title text not null,
  description text not null,
  why_it_matters text,
  file_path text not null,
  language text,
  line_start int not null,
  line_end int not null,
  evidence text not null,              -- already redacted, never contains full secrets
  evidence_start_line int not null default 1,
  recommendation text not null,
  fix_before text,
  fix_after text,
  fingerprint text not null,           -- stable across rescans (no line numbers)
  status text not null default 'detected' check (status in ('detected','reviewed','no_longer_detected')),
  ai_explanation text,
  created_at timestamptz not null default now()
);
create index findings_scan_idx on public.findings(scan_id);
create index findings_project_idx on public.findings(project_id);

-- ---------- chat_messages ----------
create table public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  role text not null check (role in ('user','assistant')),
  message text not null,
  created_at timestamptz not null default now()
);
create index chat_project_idx on public.chat_messages(project_id, created_at);

-- ---------- cleanup log (service role only) ----------
create table public.cleanup_log (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null,
  user_id uuid,
  status text not null,
  detail text,
  created_at timestamptz not null default now()
);

-- ---------- updated_at ----------
create function public.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;
create trigger projects_touch before update on public.projects
  for each row execute function public.touch_updated_at();

-- ---------- Row Level Security ----------
alter table public.profiles enable row level security;
alter table public.projects enable row level security;
alter table public.scans enable row level security;
alter table public.project_files enable row level security;
alter table public.findings enable row level security;
alter table public.chat_messages enable row level security;
alter table public.cleanup_log enable row level security;   -- no policies => inaccessible to clients

create policy profiles_select on public.profiles for select to authenticated using (id = auth.uid());
create policy profiles_update on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

create policy projects_select on public.projects for select to authenticated using (user_id = auth.uid());
create policy projects_insert on public.projects for insert to authenticated with check (user_id = auth.uid());
create policy projects_update on public.projects for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy projects_delete on public.projects for delete to authenticated using (user_id = auth.uid());

-- Child tables: access only through an owned project.
create function public.owns_project(pid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.projects p where p.id = pid and p.user_id = auth.uid());
$$;

create policy scans_all on public.scans for all to authenticated
  using (public.owns_project(project_id)) with check (public.owns_project(project_id));
create policy files_all on public.project_files for all to authenticated
  using (public.owns_project(project_id)) with check (public.owns_project(project_id));
create policy findings_all on public.findings for all to authenticated
  using (public.owns_project(project_id)) with check (public.owns_project(project_id));
create policy chat_select on public.chat_messages for select to authenticated
  using (user_id = auth.uid() and public.owns_project(project_id));
create policy chat_insert on public.chat_messages for insert to authenticated
  with check (user_id = auth.uid() and public.owns_project(project_id));
create policy chat_delete on public.chat_messages for delete to authenticated
  using (user_id = auth.uid() and public.owns_project(project_id));

-- ---------- Storage: private bucket, objects under {user_id}/{project_id}/ ----------
insert into storage.buckets (id, name, public, file_size_limit)
values ('projects', 'projects', false, 1073741824)
on conflict (id) do update set public = false;

create policy projects_obj_select on storage.objects for select to authenticated
  using (bucket_id = 'projects' and (storage.foldername(name))[1] = auth.uid()::text);
create policy projects_obj_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'projects' and (storage.foldername(name))[1] = auth.uid()::text);
create policy projects_obj_update on storage.objects for update to authenticated
  using (bucket_id = 'projects' and (storage.foldername(name))[1] = auth.uid()::text);
create policy projects_obj_delete on storage.objects for delete to authenticated
  using (bucket_id = 'projects' and (storage.foldername(name))[1] = auth.uid()::text);
