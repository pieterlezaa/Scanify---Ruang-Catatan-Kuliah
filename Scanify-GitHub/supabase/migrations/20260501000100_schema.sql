create extension if not exists pgcrypto with schema extensions;
create extension if not exists pg_trgm with schema extensions;
create schema if not exists app_private;
revoke all on schema app_private from public;
grant usage on schema app_private to authenticated;

create type public.class_role as enum ('owner','admin','member','viewer');

create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  full_name text not null check (char_length(full_name) between 1 and 100),
  username text unique check (username ~ '^[a-z0-9_]{3,32}$'),
  avatar_path text,
  university text check (char_length(university)<=120),
  study_program text check (char_length(study_program)<=120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.courses (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  course_code text check (char_length(course_code)<=30),
  lecturer text check (char_length(lecturer)<=120),
  description text check (char_length(description)<=2000),
  color text default '#3455eb' check (color ~ '^#[0-9a-fA-F]{6}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.classrooms (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles on delete restrict,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  course_code text check (char_length(course_code)<=30),
  description text check (char_length(description)<=2000),
  lecturer text check (char_length(lecturer)<=120),
  cover_path text,
  visibility text not null default 'private' check (visibility in ('private','invite')),
  is_archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.classroom_members (
  id uuid primary key default gen_random_uuid(),
  classroom_id uuid not null references public.classrooms on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  role public.class_role not null default 'member',
  joined_at timestamptz not null default now(),
  unique(classroom_id,user_id)
);
create unique index classroom_single_owner on public.classroom_members(classroom_id) where role='owner';
create table public.classroom_invites (
  id uuid primary key default gen_random_uuid(),
  classroom_id uuid not null references public.classrooms on delete cascade,
  created_by uuid references public.profiles on delete set null,
  code_hash bytea not null unique,
  expires_at timestamptz not null,
  max_uses int not null check (max_uses between 1 and 500),
  usage_count int not null default 0 check (usage_count between 0 and max_uses),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
create table app_private.invite_attempts (
  user_id uuid primary key references public.profiles on delete cascade,
  window_start timestamptz not null,
  tries int not null
);
create table public.meetings (
  id uuid primary key default gen_random_uuid(),
  course_id uuid references public.courses on delete cascade,
  classroom_id uuid references public.classrooms on delete cascade,
  created_by uuid default auth.uid() references public.profiles on delete set null,
  title text not null check (char_length(btrim(title)) between 1 and 150),
  meeting_number int not null check (meeting_number between 1 and 999),
  meeting_date date,
  description text check (char_length(description)<=2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (num_nonnulls(course_id,classroom_id)=1),
  unique(course_id,meeting_number),
  unique(classroom_id,meeting_number)
);
create table public.notes (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid default auth.uid() references public.profiles on delete set null,
  meeting_id uuid not null references public.meetings on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 150),
  description text check (char_length(description)<=2000),
  status text not null default 'ready' check (status in ('draft','ready')),
  version int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create table public.note_pages (
  id uuid primary key default gen_random_uuid(),
  note_id uuid not null references public.notes on delete cascade,
  uploaded_by uuid references public.profiles on delete set null,
  original_image_path text,
  processed_image_path text not null,
  thumbnail_path text not null,
  original_file_size bigint check (original_file_size between 0 and 1073741824),
  processed_file_size bigint not null check (processed_file_size>0),
  image_width int not null check (image_width between 1 and 16384),
  image_height int not null check (image_height between 1 and 16384),
  mime_type text not null default 'image/jpeg',
  compression_quality int check (compression_quality between 1 and 100),
  rotation int not null default 0 check (rotation in (0,90,180,270)),
  filter_type text not null default 'original' check (filter_type in ('original','grayscale','bw')),
  processing_settings jsonb not null default '{}',
  page_order int not null check (page_order>0),
  version int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(note_id,page_order) deferrable initially deferred
);
create table public.pdf_projects (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid default auth.uid() references public.profiles on delete set null,
  classroom_id uuid references public.classrooms on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 150),
  description text check (char_length(description)<=2000),
  page_size text not null default 'a4' check (page_size in ('a4','a5','letter')),
  orientation text not null default 'portrait' check (orientation in ('portrait','landscape')),
  margin int not null default 10 check (margin between 0 and 35),
  image_quality int not null default 82 check (image_quality between 35 and 98),
  settings jsonb not null default '{}',
  version int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (num_nonnulls(owner_id,classroom_id)>=1)
);
create table public.pdf_project_pages (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.pdf_projects on delete cascade,
  note_page_id uuid not null references public.note_pages on delete cascade,
  added_by uuid references public.profiles on delete set null,
  page_order int not null check (page_order>0),
  created_at timestamptz not null default now(),
  unique(project_id,page_order),
  unique(project_id,note_page_id)
);
create table public.pdf_exports (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.pdf_projects on delete cascade,
  exported_by uuid references public.profiles on delete set null,
  file_path text not null unique,
  file_name text not null check (char_length(file_name) between 1 and 160),
  file_size bigint not null check (file_size>0),
  page_count int not null check (page_count between 1 and 100),
  created_at timestamptz not null default now()
);
create table public.comments (
  id uuid primary key default gen_random_uuid(),
  note_id uuid not null references public.notes on delete cascade,
  user_id uuid default auth.uid() references public.profiles on delete set null,
  content text not null check (char_length(btrim(content)) between 1 and 3000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references public.profiles on delete cascade,
  actor_id uuid references public.profiles on delete set null,
  type text not null,
  title text not null,
  message text not null,
  reference_id uuid,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);
create table public.activity_logs (
  id uuid primary key default gen_random_uuid(),
  classroom_id uuid not null references public.classrooms on delete cascade,
  actor_id uuid references public.profiles on delete set null,
  action_type text not null,
  entity_type text not null,
  entity_id uuid not null,
  metadata jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create table public.user_settings (
  user_id uuid primary key default auth.uid() references public.profiles on delete cascade,
  theme text not null default 'system' check (theme in ('system','light','dark')),
  default_image_quality int not null default 82 check (default_image_quality between 35 and 98),
  default_pdf_page_size text not null default 'a4' check (default_pdf_page_size in ('a4','a5','letter')),
  notification_preferences jsonb not null default '{"classroom":true}',
  updated_at timestamptz not null default now()
);
create table public.favorites (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles on delete cascade,
  note_id uuid not null references public.notes on delete cascade,
  created_at timestamptz not null default now(),
  unique(user_id,note_id)
);
create table app_private.legacy_imports (
  user_id uuid not null references public.profiles on delete cascade,
  kind text not null check (kind in ('workspace','note','project')),
  source_id text not null check (char_length(source_id) between 1 and 160),
  target_id uuid not null,
  primary key(user_id,kind,source_id)
);
create table app_private.uploads (
  path text primary key,
  user_id uuid not null,
  bucket text not null,
  byte_count bigint not null check (byte_count>0),
  created_at timestamptz not null default now(),
  attached boolean not null default false
);

create index courses_owner_date on public.courses(owner_id,created_at desc);
create index courses_name_search on public.courses using gin (name extensions.gin_trgm_ops);
create index classrooms_owner_idx on public.classrooms(owner_id);
create index classrooms_name_search on public.classrooms using gin (name extensions.gin_trgm_ops);
create index memberships_user_idx on public.classroom_members(user_id,classroom_id);
create index invites_room_idx on public.classroom_invites(classroom_id,created_at desc);
create index invites_creator_idx on public.classroom_invites(created_by);
create index meetings_creator_idx on public.meetings(created_by);
create index notes_meeting_idx on public.notes(meeting_id,created_at desc);
create index notes_owner_idx on public.notes(owner_id);
create index notes_title_search on public.notes using gin (title extensions.gin_trgm_ops);
create index pages_uploader_idx on public.note_pages(uploaded_by);
create index pages_original_path on public.note_pages(original_image_path);
create index pages_processed_path on public.note_pages(processed_image_path);
create index pages_thumbnail_path on public.note_pages(thumbnail_path);
create index projects_owner_idx on public.pdf_projects(owner_id,created_at desc);
create index projects_room_idx on public.pdf_projects(classroom_id);
create index project_pages_page_idx on public.pdf_project_pages(note_page_id);
create index project_pages_actor_idx on public.pdf_project_pages(added_by);
create index exports_project_idx on public.pdf_exports(project_id,created_at desc);
create index exports_actor_idx on public.pdf_exports(exported_by);
create index comments_note_idx on public.comments(note_id,created_at);
create index comments_user_idx on public.comments(user_id);
create index notifications_user_idx on public.notifications(recipient_id,is_read,created_at desc);
create index notifications_actor_idx on public.notifications(actor_id);
create index activity_room_idx on public.activity_logs(classroom_id,created_at desc);
create index activity_actor_idx on public.activity_logs(actor_id);
create index favorites_note_idx on public.favorites(note_id);
create index uploads_user_idx on app_private.uploads(user_id);
create index profiles_avatar_path on public.profiles(avatar_path);
create index classrooms_cover_path on public.classrooms(cover_path);

create function app_private.touch() returns trigger language plpgsql set search_path='' as $$
begin new.updated_at=now(); return new; end $$;
do $$
declare t text;
begin
  foreach t in array array['profiles','courses','classrooms','meetings','notes','note_pages','pdf_projects','comments','user_settings'] loop
    execute format('create trigger touch before update on public.%I for each row execute function app_private.touch()',t);
  end loop;
end $$;

create function app_private.signup() returns trigger language plpgsql security definer set search_path='' as $$
begin
  insert into public.profiles(id,full_name)
    values(new.id,coalesce(nullif(left(btrim(new.raw_user_meta_data->>'full_name'),100),''),'Pengguna Scanify'));
  insert into public.user_settings(user_id) values(new.id);
  return new;
end $$;
create trigger scanify_signup after insert on auth.users for each row execute function app_private.signup();

do $$
declare t text;
begin
  foreach t in array array['profiles','courses','classrooms','classroom_members','classroom_invites','meetings','notes','note_pages','pdf_projects','pdf_project_pages','pdf_exports','comments','notifications','activity_logs','user_settings','favorites'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('revoke all on public.%I from public, anon, authenticated',t);
  end loop;
end $$;
