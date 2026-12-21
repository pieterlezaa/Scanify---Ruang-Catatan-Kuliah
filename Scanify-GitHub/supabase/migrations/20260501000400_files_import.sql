insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values
('avatars','avatars',false,3145728,array['image/jpeg','image/png','image/webp']),
('original-scans','original-scans',false,15728640,array['image/jpeg','image/png','image/webp']),
('processed-scans','processed-scans',false,5242880,array['image/jpeg']),
('thumbnails','thumbnails',false,1048576,array['image/jpeg']),
('pdf-exports','pdf-exports',false,26214400,array['application/pdf']),
('classroom-covers','classroom-covers',false,5242880,array['image/jpeg','image/png','image/webp'])
on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;

create policy scanify_files on storage.objects for select to authenticated using (
  case bucket_id
  when 'avatars' then exists(select 1 from public.profiles p where p.avatar_path=storage.objects.name)
  when 'classroom-covers' then exists(select 1 from public.classrooms c where c.cover_path=storage.objects.name)
  when 'original-scans' then exists(select 1 from public.note_pages p where p.original_image_path=storage.objects.name)
  when 'processed-scans' then exists(select 1 from public.note_pages p where p.processed_image_path=storage.objects.name)
  when 'thumbnails' then exists(select 1 from public.note_pages p where p.thumbnail_path=storage.objects.name)
  when 'pdf-exports' then exists(select 1 from public.pdf_exports e where e.file_path=storage.objects.name)
  else false end
);

alter table app_private.uploads add column deleting boolean not null default false;
create function public.reserve_asset(p_user uuid,p_path text,p_bucket text,p_size bigint,p_quota bigint)
returns void language plpgsql security definer set search_path='' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(p_user::text,101));
  if p_size<=0 or p_size+coalesce((select sum(byte_count) from app_private.uploads where user_id=p_user),0)>p_quota
    then raise exception 'Kuota penyimpanan akun telah tercapai.'; end if;
  insert into app_private.uploads(path,user_id,bucket,byte_count) values(p_path,p_user,p_bucket,p_size);
end $$;
create function app_private.take_asset(p_bucket text,p_path text) returns bigint
language plpgsql set search_path='' as $$
declare bytes bigint;
begin
  if auth.uid() is null then raise exception 'Silakan masuk.'; end if;
  update app_private.uploads set attached=true where path=p_path and bucket=p_bucket and user_id=auth.uid()
    and not attached and not deleting and created_at>now()-interval '1 hour'
    and exists(select 1 from storage.objects o where o.bucket_id=p_bucket and o.name=p_path)
    returning byte_count into bytes;
  if not found then raise exception 'Berkas belum siap, kedaluwarsa, atau sudah digunakan.'; end if;
  return bytes;
end $$;
create function public.storage_usage() returns bigint
language sql stable security definer set search_path='' as $$
  select coalesce(sum(byte_count),0)::bigint from app_private.uploads where user_id=auth.uid()
$$;
create function public.storage_discard(p_user uuid,p_paths text[])
returns table(path text,bucket text) language sql security definer set search_path='' as $$
  update app_private.uploads u set deleting=true where u.user_id=p_user and u.path=any(p_paths) and not u.attached
    returning u.path,u.bucket
$$;
create function public.storage_collect(p_limit int default 100)
returns table(path text,bucket text) language sql security definer set search_path='' as $$
  with stale as (
    select u.path from app_private.uploads u where u.created_at<now()-interval '1 hour'
    and (u.deleting or not u.attached
      or case u.bucket when 'avatars' then not exists(select 1 from public.profiles where avatar_path=u.path)
      when 'classroom-covers' then not exists(select 1 from public.classrooms where cover_path=u.path)
      when 'original-scans' then not exists(select 1 from public.note_pages where original_image_path=u.path)
      when 'processed-scans' then not exists(select 1 from public.note_pages where processed_image_path=u.path)
      when 'thumbnails' then not exists(select 1 from public.note_pages where thumbnail_path=u.path)
      when 'pdf-exports' then not exists(select 1 from public.pdf_exports where file_path=u.path)
      else false end)
    order by u.created_at limit greatest(1,least(p_limit,500)) for update skip locked
  )
  update app_private.uploads u set deleting=true from stale where u.path=stale.path returning u.path,u.bucket
$$;
create function public.storage_removed(p_paths text[]) returns void
language sql security definer set search_path='' as $$
  delete from app_private.uploads u where u.path=any(p_paths) and u.deleting
    and not exists(select 1 from storage.objects o where o.bucket_id=u.bucket and o.name=u.path)
$$;
create function public.set_avatar(p_path text) returns void
language plpgsql security definer set search_path='' as $$
begin
  perform app_private.take_asset('avatars',p_path);
  update public.profiles set avatar_path=p_path where id=auth.uid();
end $$;
create function public.set_cover(p_room uuid,p_path text) returns void
language plpgsql security definer set search_path='' as $$
begin
  if not app_private.manage(p_room) or not app_private.write_class(p_room) then raise exception 'Akses ditolak.'; end if;
  perform app_private.take_asset('classroom-covers',p_path);
  update public.classrooms set cover_path=p_path where id=p_room;
end $$;

create function public.save_note_page(p_note uuid,p_page uuid,p_version int,p_original text,p_processed text,p_thumbnail text,
  p_width int,p_height int,p_quality int,p_rotation int,p_filter text,p_settings jsonb,p_legacy_size bigint default null)
returns public.note_pages language plpgsql security definer set search_path='' as $$
declare pg public.note_pages; processed_size bigint; original_size bigint;
begin
  if not app_private.edit_note(p_note) then raise exception 'Akses ditolak.'; end if;
  perform 1 from public.notes where id=p_note and deleted_at is null for update;
  if not found then raise exception 'Catatan tidak ditemukan.'; end if;
  if p_settings is null or pg_column_size(p_settings)>16384 then raise exception 'Pengaturan gambar tidak valid.'; end if;
  processed_size=app_private.take_asset('processed-scans',p_processed);
  perform app_private.take_asset('thumbnails',p_thumbnail);
  if p_page is null then
    if p_original is not null then original_size=app_private.take_asset('original-scans',p_original); end if;
    insert into public.note_pages(note_id,uploaded_by,original_image_path,processed_image_path,thumbnail_path,
      original_file_size,processed_file_size,image_width,image_height,compression_quality,rotation,filter_type,processing_settings,page_order)
    select p_note,auth.uid(),p_original,p_processed,p_thumbnail,coalesce(original_size,p_legacy_size),processed_size,
      p_width,p_height,p_quality,p_rotation,p_filter,p_settings,coalesce(max(page_order),0)+1 from public.note_pages where note_id=p_note
    returning * into pg;
  else
    update public.note_pages set processed_image_path=p_processed,thumbnail_path=p_thumbnail,processed_file_size=processed_size,
      image_width=p_width,image_height=p_height,compression_quality=p_quality,rotation=p_rotation,filter_type=p_filter,
      processing_settings=p_settings,version=version+1 where id=p_page and note_id=p_note and version=p_version returning * into pg;
    if not found then raise exception 'Halaman telah berubah. Muat ulang sebelum menyimpan.'; end if;
  end if;
  update public.notes set version=version+1 where id=p_note;
  return pg;
end $$;
create function public.remove_note_page(p_note uuid,p_page uuid,p_version int) returns void
language plpgsql security definer set search_path='' as $$
begin
  if not app_private.edit_note(p_note) then raise exception 'Akses ditolak.'; end if;
  perform 1 from public.notes where id=p_note and deleted_at is null for update;
  if not found then raise exception 'Catatan tidak ditemukan.'; end if;
  delete from public.note_pages where id=p_page and note_id=p_note and version=p_version;
  if not found then raise exception 'Halaman telah berubah.'; end if;
  update public.notes set version=version+1 where id=p_note;
end $$;
create function public.record_export(p_project uuid,p_version int,p_file text,p_name text,p_count int)
returns public.pdf_exports language plpgsql security definer set search_path='' as $$
declare result public.pdf_exports; bytes bigint;
begin
  if not app_private.edit_project(p_project) then raise exception 'Akses ditolak.'; end if;
  perform 1 from public.pdf_projects where id=p_project and version=p_version for update;
  if not found then raise exception 'Proyek telah berubah.'; end if;
  if p_count<>(select count(*) from public.pdf_project_pages where project_id=p_project) then raise exception 'Jumlah halaman berubah.'; end if;
  bytes=app_private.take_asset('pdf-exports',p_file);
  insert into public.pdf_exports(project_id,exported_by,file_path,file_name,file_size,page_count)
    values(p_project,auth.uid(),p_file,p_name,bytes,p_count) returning * into result;
  return result;
end $$;

create function public.import_workspace(p_key text,p_name text,p_number int,p_date timestamptz default now(),p_course_code text default null,
  p_lecturer text default null,p_description text default null,p_color text default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare course uuid; meeting uuid; person uuid:=auth.uid();
begin
  if person is null then raise exception 'Silakan masuk.'; end if;
  perform pg_advisory_xact_lock(hashtextextended(person::text||p_key,201));
  select target_id into meeting from app_private.legacy_imports where user_id=person and kind='workspace' and source_id=p_key;
  if exists(select 1 from public.meetings where id=meeting) then return meeting; end if;
  insert into public.courses(owner_id,name,course_code,lecturer,description,color,created_at)
    values(person,p_name,p_course_code,p_lecturer,p_description,coalesce(p_color,'#3455eb'),coalesce(p_date,now())) returning id into course;
  insert into public.meetings(course_id,created_by,title,meeting_number,created_at)
    values(course,person,'Pertemuan '||p_number,p_number,coalesce(p_date,now())) returning id into meeting;
  insert into app_private.legacy_imports values(person,'workspace',p_key,meeting)
    on conflict(user_id,kind,source_id) do update set target_id=excluded.target_id;
  return meeting;
end $$;
create function public.import_lookup(p_kind text,p_key text) returns uuid language sql stable security definer set search_path='' as $$
  select case p_kind
      when 'note' then (select id from public.notes where id=i.target_id and owner_id=auth.uid() and deleted_at is null)
      when 'project' then (select id from public.pdf_projects where id=i.target_id and owner_id=auth.uid())
    end
  from app_private.legacy_imports i where i.user_id=auth.uid() and i.kind=p_kind and i.source_id=p_key
$$;
create function public.import_note(p_key text,p_meeting uuid,p_title text,p_date timestamptz,p_original text,p_processed text,p_thumbnail text,
  p_width int,p_height int,p_quality int,p_rotation int,p_filter text,p_settings jsonb,p_legacy_size bigint,p_description text default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare note uuid; person uuid:=auth.uid();
begin
  if not exists(select 1 from public.meetings m where m.id=p_meeting and app_private.own_course(m.course_id))
    then raise exception 'Pertemuan pribadi tidak ditemukan.'; end if;
  perform pg_advisory_xact_lock(hashtextextended(person::text||p_key,202));
  note=public.import_lookup('note',p_key);
  if note is not null then return note; end if;
  insert into public.notes(meeting_id,owner_id,title,description,created_at)
    values(p_meeting,person,p_title,p_description,coalesce(p_date,now())) returning id into note;
  perform public.save_note_page(note,null,null,p_original,p_processed,p_thumbnail,p_width,p_height,p_quality,p_rotation,p_filter,p_settings,p_legacy_size);
  insert into app_private.legacy_imports values(person,'note',p_key,note)
    on conflict(user_id,kind,source_id) do update set target_id=excluded.target_id;
  return note;
end $$;
create function public.import_project(p_key text,p_title text,p_size text,p_orientation text,p_margin int,p_quality int,p_pages uuid[])
returns uuid language plpgsql security definer set search_path='' as $$
declare project uuid; person uuid:=auth.uid();
begin
  if person is null then raise exception 'Silakan masuk.'; end if;
  perform pg_advisory_xact_lock(hashtextextended(person::text||p_key,203));
  project=public.import_lookup('project',p_key);
  if project is not null then return project; end if;
  insert into public.pdf_projects(owner_id,title) values(person,p_title) returning id into project;
  perform public.save_pdf_project(project,1,p_title,p_size,p_orientation,p_margin,p_quality,p_pages);
  insert into app_private.legacy_imports values(person,'project',p_key,project)
    on conflict(user_id,kind,source_id) do update set target_id=excluded.target_id;
  return project;
end $$;
revoke execute on function app_private.take_asset(text,text) from public,anon,authenticated;
revoke execute on function public.reserve_asset(uuid,text,text,bigint,bigint),public.storage_discard(uuid,text[]),
  public.storage_collect(int),public.storage_removed(text[]) from public,anon,authenticated;
grant execute on function public.reserve_asset(uuid,text,text,bigint,bigint),public.storage_discard(uuid,text[]),
  public.storage_collect(int),public.storage_removed(text[]) to service_role;
revoke execute on function public.storage_usage(),public.set_avatar(text),public.set_cover(uuid,text),
  public.save_note_page(uuid,uuid,int,text,text,text,int,int,int,int,text,jsonb,bigint),
  public.remove_note_page(uuid,uuid,int),public.record_export(uuid,int,text,text,int),
  public.import_workspace(text,text,int,timestamptz,text,text,text,text),public.import_lookup(text,text),
  public.import_note(text,uuid,text,timestamptz,text,text,text,int,int,int,int,text,jsonb,bigint,text),
  public.import_project(text,text,text,text,int,int,uuid[]) from public,anon;
grant execute on function public.storage_usage(),public.set_avatar(text),public.set_cover(uuid,text),
  public.save_note_page(uuid,uuid,int,text,text,text,int,int,int,int,text,jsonb,bigint),
  public.remove_note_page(uuid,uuid,int),public.record_export(uuid,int,text,text,int),
  public.import_workspace(text,text,int,timestamptz,text,text,text,text),public.import_lookup(text,text),
  public.import_note(text,uuid,text,timestamptz,text,text,text,int,int,int,int,text,jsonb,bigint,text),
  public.import_project(text,text,text,text,int,int,uuid[]) to authenticated;

-- Additional pages can be retried independently after restoring an exported JSON backup.
alter table app_private.legacy_imports drop constraint legacy_imports_kind_check;
alter table app_private.legacy_imports add check (kind in ('workspace','note','project','page','course'));
create function public.import_course(p_key text,p_name text,p_course_code text,p_lecturer text,p_description text,p_color text,p_created timestamptz)
returns uuid language plpgsql security definer set search_path='' as $$
declare course uuid; person uuid:=auth.uid();
begin
  if person is null then raise exception 'Silakan masuk.'; end if;
  perform pg_advisory_xact_lock(hashtextextended(person::text||p_key,204));
  select target_id into course from app_private.legacy_imports where user_id=person and kind='course' and source_id=p_key;
  if exists(select 1 from public.courses where id=course and owner_id=person) then return course; end if;
  insert into public.courses(owner_id,name,course_code,lecturer,description,color,created_at)
    values(person,p_name,p_course_code,p_lecturer,p_description,coalesce(p_color,'#3455eb'),coalesce(p_created,now())) returning id into course;
  insert into app_private.legacy_imports values(person,'course',p_key,course)
    on conflict(user_id,kind,source_id) do update set target_id=excluded.target_id;
  return course;
end $$;
create function public.import_meeting(p_key text,p_course uuid,p_title text,p_number int,p_date date,p_description text)
returns uuid language plpgsql security definer set search_path='' as $$
declare result uuid; person uuid:=auth.uid();
begin
  if not app_private.own_course(p_course) then raise exception 'Mata kuliah tidak ditemukan.'; end if;
  perform pg_advisory_xact_lock(hashtextextended(person::text||p_key,201));
  select target_id into result from app_private.legacy_imports where user_id=person and kind='workspace' and source_id=p_key;
  if exists(select 1 from public.meetings where id=result and course_id=p_course) then return result; end if;
  insert into public.meetings(course_id,created_by,title,meeting_number,meeting_date,description)
    values(p_course,person,p_title,p_number,p_date,p_description) on conflict(course_id,meeting_number) do nothing returning id into result;
  if result is null then select id into result from public.meetings where course_id=p_course and meeting_number=p_number; end if;
  insert into app_private.legacy_imports values(person,'workspace',p_key,result)
    on conflict(user_id,kind,source_id) do update set target_id=excluded.target_id;
  return result;
end $$;
create or replace function public.import_lookup(p_kind text,p_key text) returns uuid language sql stable security definer set search_path='' as $$
  select case p_kind
      when 'note' then (select id from public.notes where id=i.target_id and owner_id=auth.uid() and deleted_at is null)
      when 'project' then (select id from public.pdf_projects where id=i.target_id and owner_id=auth.uid())
      when 'page' then (select p.id from public.note_pages p join public.notes n on n.id=p.note_id
        where p.id=i.target_id and n.owner_id=auth.uid() and n.deleted_at is null)
    end from app_private.legacy_imports i where i.user_id=auth.uid() and i.kind=p_kind and i.source_id=p_key
$$;
create function public.import_page(p_key text,p_note uuid,p_original text,p_processed text,p_thumbnail text,
  p_width int,p_height int,p_quality int,p_rotation int,p_filter text,p_settings jsonb,p_legacy_size bigint)
returns uuid language plpgsql security definer set search_path='' as $$
declare result uuid; person uuid:=auth.uid();
begin
  if not exists(select 1 from public.notes n join public.meetings m on m.id=n.meeting_id where n.id=p_note and app_private.own_course(m.course_id))
    then raise exception 'Catatan pribadi tidak ditemukan.'; end if;
  perform pg_advisory_xact_lock(hashtextextended(person::text||p_key,205));
  result=public.import_lookup('page',p_key);
  if result is not null then return result; end if;
  select id into result from public.save_note_page(p_note,null,null,p_original,p_processed,p_thumbnail,
    p_width,p_height,p_quality,p_rotation,p_filter,p_settings,p_legacy_size);
  insert into app_private.legacy_imports values(person,'page',p_key,result)
    on conflict(user_id,kind,source_id) do update set target_id=excluded.target_id;
  return result;
end $$;
create function public.import_empty_note(p_key text,p_meeting uuid,p_title text,p_date timestamptz,p_description text)
returns uuid language plpgsql security definer set search_path='' as $$
declare result uuid; person uuid:=auth.uid();
begin
  if not exists(select 1 from public.meetings m where m.id=p_meeting and app_private.own_course(m.course_id))
    then raise exception 'Pertemuan pribadi tidak ditemukan.'; end if;
  perform pg_advisory_xact_lock(hashtextextended(person::text||p_key,202));
  result=public.import_lookup('note',p_key);
  if result is not null then return result; end if;
  insert into public.notes(meeting_id,owner_id,title,description,created_at)
    values(p_meeting,person,p_title,p_description,coalesce(p_date,now())) returning id into result;
  insert into app_private.legacy_imports values(person,'note',p_key,result)
    on conflict(user_id,kind,source_id) do update set target_id=excluded.target_id;
  return result;
end $$;
revoke execute on function public.import_course(text,text,text,text,text,text,timestamptz),
  public.import_meeting(text,uuid,text,int,date,text),public.import_page(text,uuid,text,text,text,int,int,int,int,text,jsonb,bigint),
  public.import_empty_note(text,uuid,text,timestamptz,text) from public,anon;
grant execute on function public.import_course(text,text,text,text,text,text,timestamptz),
  public.import_meeting(text,uuid,text,int,date,text),public.import_page(text,uuid,text,text,text,int,int,int,int,text,jsonb,bigint),
  public.import_empty_note(text,uuid,text,timestamptz,text) to authenticated;
