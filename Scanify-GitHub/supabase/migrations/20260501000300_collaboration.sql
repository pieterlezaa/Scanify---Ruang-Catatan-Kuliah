create function public.create_classroom(p_name text,p_course_code text default null,p_lecturer text default null,p_description text default null)
returns public.classrooms language plpgsql security definer set search_path='' as $$
declare room public.classrooms;
begin
  if auth.uid() is null then raise exception 'Silakan masuk.'; end if;
  insert into public.classrooms(owner_id,name,course_code,lecturer,description,visibility)
    values(auth.uid(),p_name,p_course_code,p_lecturer,p_description,'invite') returning * into room;
  insert into public.classroom_members(classroom_id,user_id,role) values(room.id,auth.uid(),'owner');
  return room;
end $$;
create function public.make_invite(p_room uuid,p_hours int default 72,p_max_uses int default 30)
returns table(id uuid,code text) language plpgsql security definer set search_path='' as $$
declare plaintext text;
begin
  if not app_private.manage(p_room) or not app_private.write_class(p_room) or
    not exists(select 1 from public.classrooms where classrooms.id=p_room and visibility='invite')
    then raise exception 'Undangan belum diaktifkan atau akses ditolak.'; end if;
  if p_hours is null or p_hours not between 1 and 720 then raise exception 'Masa berlaku 1–720 jam.'; end if;
  plaintext=upper(encode(extensions.gen_random_bytes(12),'hex'));
  return query insert into public.classroom_invites(classroom_id,created_by,code_hash,expires_at,max_uses)
    values(p_room,auth.uid(),extensions.digest(plaintext,'sha256'),now()+make_interval(hours=>p_hours),p_max_uses)
    returning classroom_invites.id,plaintext;
end $$;
create function public.revoke_invite(p_id uuid) returns void
language plpgsql security definer set search_path='' as $$
begin
  update public.classroom_invites set is_active=false where id=p_id and app_private.manage(classroom_id);
  if not found then raise exception 'Undangan tidak ditemukan.'; end if;
end $$;

create function public.redeem_invite(p_code text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare invite public.classroom_invites; attempts int; person uuid:=auth.uid();
begin
  if person is null then raise exception 'Silakan masuk.'; end if;
  insert into app_private.invite_attempts as a values(person,now(),1)
    on conflict(user_id) do update set
      tries=case when a.window_start<now()-interval '15 minutes' then 1 else least(a.tries+1,100) end,
      window_start=case when a.window_start<now()-interval '15 minutes' then now() else a.window_start end
    returning tries into attempts;
  if attempts>10 then return jsonb_build_object('error','Terlalu banyak percobaan. Coba lagi dalam 15 menit.'); end if;
  if upper(p_code) !~ '^[A-F0-9 -]{24,36}$' or p_code is null then
    return jsonb_build_object('error','Kode undangan tidak valid.');
  end if;
  select i.* into invite from public.classroom_invites i
    where i.code_hash=extensions.digest(regexp_replace(upper(p_code),'[ -]','','g'),'sha256') for update;
  if not found then return jsonb_build_object('error','Kode undangan tidak valid.'); end if;
  if exists(select 1 from public.classroom_members where classroom_id=invite.classroom_id and user_id=person)
    then return jsonb_build_object('classroom_id',invite.classroom_id,'existing',true); end if;
  if not invite.is_active or invite.expires_at<=now() or invite.usage_count>=invite.max_uses or
    not exists(select 1 from public.classrooms where id=invite.classroom_id and not is_archived and visibility='invite')
    then return jsonb_build_object('error','Undangan tidak aktif, sudah kedaluwarsa, atau kuotanya habis.'); end if;
  insert into public.classroom_members(classroom_id,user_id,role) values(invite.classroom_id,person,'member')
    on conflict(classroom_id,user_id) do nothing;
  if found then update public.classroom_invites set usage_count=usage_count+1 where id=invite.id; end if;
  return jsonb_build_object('classroom_id',invite.classroom_id);
end $$;

create function app_private.assign_owner(p_room uuid,p_person uuid) returns void
language plpgsql set search_path='' as $$
begin
  if not exists(select 1 from public.classroom_members where classroom_id=p_room and user_id=p_person)
    then raise exception 'Pilih anggota kelas.'; end if;
  update public.classroom_members set role='admin' where classroom_id=p_room and role='owner' and user_id<>p_person;
  update public.classroom_members set role='owner' where classroom_id=p_room and user_id=p_person;
  update public.classrooms set owner_id=p_person where id=p_room;
end $$;
create function public.transfer_classroom(p_room uuid,p_person uuid) returns void
language plpgsql security definer set search_path='' as $$
begin
  if not exists(select 1 from public.classrooms where id=p_room and owner_id=auth.uid() for update)
    then raise exception 'Hanya pemilik kelas yang dapat memindahkan kepemilikan.'; end if;
  perform app_private.assign_owner(p_room,p_person);
end $$;
create function public.set_member_role(p_room uuid,p_person uuid,p_role public.class_role) returns void
language plpgsql security definer set search_path='' as $$
declare role_before public.class_role; caller public.class_role;
begin
  perform 1 from public.classrooms where id=p_room for update;
  caller=app_private.role_in(p_room);
  select role into role_before from public.classroom_members where classroom_id=p_room and user_id=p_person for update;
  if caller is null or role_before is null or role_before='owner' or p_role='owner'
    or (caller<>'owner' and not (caller='admin' and role_before in ('member','viewer') and coalesce(p_role in ('member','viewer'),true)))
    then raise exception 'Akses ditolak.'; end if;
  if p_role is null then delete from public.classroom_members where classroom_id=p_room and user_id=p_person;
  else update public.classroom_members set role=p_role where classroom_id=p_room and user_id=p_person; end if;
end $$;
create function public.leave_classroom(p_room uuid) returns void
language plpgsql security definer set search_path='' as $$
begin
  perform 1 from public.classrooms where id=p_room for update;
  if app_private.role_in(p_room)='owner' then raise exception 'Pindahkan kepemilikan kelas terlebih dahulu.'; end if;
  delete from public.classroom_members where classroom_id=p_room and user_id=auth.uid();
end $$;
create function public.delete_classroom(p_room uuid) returns void
language plpgsql security definer set search_path='' as $$
begin
  delete from public.classrooms where id=p_room and owner_id=auth.uid() and is_archived;
  if not found then raise exception 'Pemilik perlu mengarsipkan kelas sebelum menghapusnya.'; end if;
end $$;

create function public.update_note(p_id uuid,p_version int,p_title text,p_description text,p_delete boolean default false,p_publish boolean default false)
returns public.notes language plpgsql security definer set search_path='' as $$
declare changed public.notes;
begin
  if not app_private.edit_note(p_id) then raise exception 'Akses ditolak.'; end if;
  update public.notes set title=p_title,description=p_description,version=version+1,
     deleted_at=case when p_delete then now() else null end,
     status=case when p_publish then 'ready' else status end
    where id=p_id and version=p_version and deleted_at is null returning * into changed;
  if not found then raise exception 'Catatan telah berubah. Muat ulang sebelum menyimpan.'; end if;
  if p_delete then
    delete from public.pdf_project_pages pp using public.note_pages np where pp.note_page_id=np.id and np.note_id=p_id;
    delete from public.note_pages where note_id=p_id;
  end if;
  return changed;
end $$;
create function public.reorder_note_pages(p_note uuid,p_version int,p_pages uuid[])
returns void language plpgsql security definer set search_path='' as $$
begin
  if not app_private.edit_note(p_note) then raise exception 'Akses ditolak.'; end if;
  update public.notes set version=version+1 where id=p_note and version=p_version;
  if not found then raise exception 'Susunan halaman telah berubah. Muat ulang terlebih dahulu.'; end if;
  if cardinality(p_pages)<>(select count(*) from public.note_pages where note_id=p_note)
    or cardinality(p_pages)<>(select count(distinct x) from unnest(p_pages) x)
    or exists(select 1 from unnest(p_pages) x left join public.note_pages p on p.id=x and p.note_id=p_note where p.id is null)
    then raise exception 'Daftar halaman tidak valid.'; end if;
  update public.note_pages p set page_order=s.ord from unnest(p_pages) with ordinality s(id,ord) where p.id=s.id;
end $$;

create function public.save_pdf_project(p_project uuid,p_version int,p_title text,p_page_size text,
  p_orientation text,p_margin int,p_quality int,p_pages uuid[],p_description text default null)
returns public.pdf_projects language plpgsql security definer set search_path='' as $$
declare changed public.pdf_projects;
begin
  if not app_private.edit_project(p_project) then raise exception 'Akses ditolak.'; end if;
  if p_pages is null or cardinality(p_pages)>100 or cardinality(p_pages)<>(select count(distinct x) from unnest(p_pages) x)
    then raise exception 'Pilih hingga 100 halaman tanpa duplikat.'; end if;
  update public.pdf_projects set title=p_title,description=p_description,page_size=p_page_size,orientation=p_orientation,
    margin=p_margin,image_quality=p_quality,version=version+1 where id=p_project and version=p_version returning * into changed;
  if not found then raise exception 'Proyek telah berubah. Muat ulang sebelum menyimpan.'; end if;
  if exists(select 1 from unnest(p_pages) x left join public.note_pages p on p.id=x
    left join public.notes n on n.id=p.note_id left join public.meetings m on m.id=n.meeting_id
    where p.id is null or n.deleted_at is not null or n.status<>'ready'
      or m.classroom_id is distinct from changed.classroom_id
      or (m.classroom_id is null and not app_private.own_course(m.course_id)))
    then raise exception 'Halaman harus berasal dari ruang yang sama.'; end if;
  delete from public.pdf_project_pages where project_id=p_project;
  insert into public.pdf_project_pages(project_id,note_page_id,added_by,page_order)
    select p_project,x,auth.uid(),ord from unnest(p_pages) with ordinality s(x,ord);
  return changed;
end $$;

create function app_private.before_user_delete() returns trigger
language plpgsql security definer set search_path='' as $$
declare room uuid; successor uuid;
begin
  for room in select id from public.classrooms where owner_id=old.id order by id for update loop
    select user_id into successor from public.classroom_members where classroom_id=room and user_id<>old.id
      order by case role when 'admin' then 0 when 'member' then 1 else 2 end,joined_at,user_id limit 1;
    if successor is null then delete from public.classrooms where id=room;
    else perform app_private.assign_owner(room,successor); end if;
  end loop;
  delete from public.pdf_projects where owner_id=old.id and classroom_id is null;
  return old;
end $$;
create trigger scanify_before_delete before delete on auth.users for each row execute function app_private.before_user_delete();

create function app_private.live_change() returns trigger language plpgsql security definer set search_path='' as $$
declare room uuid; row_data jsonb; actor uuid:=auth.uid(); event_id uuid; visible boolean:=true;
begin
  if tg_op='DELETE' then row_data=to_jsonb(old); else row_data=to_jsonb(new); end if;
  event_id=(row_data->>'id')::uuid;
  case tg_table_name
    when 'classrooms' then room=event_id;
    when 'classroom_members' then
      room=(row_data->>'classroom_id')::uuid;
      perform realtime.send('{}'::jsonb,'ubah','scanify:user:'||(row_data->>'user_id'),true);
    when 'notes' then
      select classroom_id into room from public.meetings where id=(row_data->>'meeting_id')::uuid;
      visible=row_data->>'status'='ready';
    when 'note_pages' then
      select m.classroom_id,n.status='ready' into room,visible from public.notes n join public.meetings m on m.id=n.meeting_id
        where n.id=(row_data->>'note_id')::uuid;
    when 'comments' then
      select m.classroom_id,n.status='ready' into room,visible from public.notes n join public.meetings m on m.id=n.meeting_id
        where n.id=(row_data->>'note_id')::uuid;
    when 'pdf_project_pages' then select classroom_id into room from public.pdf_projects where id=(row_data->>'project_id')::uuid;
    when 'pdf_exports' then select classroom_id into room from public.pdf_projects where id=(row_data->>'project_id')::uuid;
    when 'notifications' then
      perform realtime.send('{}'::jsonb,'ubah','scanify:user:'||(row_data->>'recipient_id'),true);
    else room=(row_data->>'classroom_id')::uuid;
  end case;
  if room is not null and visible and exists(select 1 from public.classrooms where id=room) then
    perform realtime.send('{}'::jsonb,'ubah','scanify:class:'||room,true);
    if tg_table_name in ('notes','comments','pdf_projects','classroom_members') and actor is not null then
      insert into public.activity_logs(classroom_id,actor_id,action_type,entity_type,entity_id)
        values(room,actor,lower(tg_op),tg_table_name,event_id);
    end if;
    if tg_table_name in ('notes','comments') and
       (tg_op='INSERT' or (tg_table_name='notes' and tg_op='UPDATE' and to_jsonb(old)->>'status'='draft')) and actor is not null then
      insert into public.notifications(recipient_id,actor_id,type,title,message,reference_id)
        select cm.user_id,actor,tg_table_name,
          case when tg_table_name='notes' then 'Catatan baru' else 'Komentar baru' end,
          c.name,case when tg_table_name='notes' then event_id else (row_data->>'note_id')::uuid end
        from public.classroom_members cm join public.classrooms c on c.id=cm.classroom_id
        join public.user_settings s on s.user_id=cm.user_id where cm.classroom_id=room and cm.user_id<>actor
        and s.notification_preferences->'classroom' is distinct from 'false'::jsonb;
    end if;
  end if;
  return null;
end $$;
do $$
declare t text;
begin
  foreach t in array array['classrooms','classroom_members','meetings','notes','note_pages','pdf_projects','pdf_project_pages','pdf_exports','comments','notifications'] loop
    execute format('create trigger live_change after insert or update or delete on public.%I for each row execute function app_private.live_change()',t);
  end loop;
end $$;
create policy scanify_live_read on realtime.messages for select to authenticated using (
  realtime.topic()='scanify:user:'||auth.uid()
  or case when realtime.topic() ~ '^scanify:class:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     then app_private.role_in(split_part(realtime.topic(),':',3)::uuid) is not null else false end
);

revoke execute on function app_private.assign_owner(uuid,uuid),app_private.before_user_delete(),app_private.live_change() from public,anon,authenticated;
revoke execute on function public.create_classroom(text,text,text,text),public.make_invite(uuid,int,int),public.revoke_invite(uuid),
  public.redeem_invite(text),public.transfer_classroom(uuid,uuid),public.set_member_role(uuid,uuid,public.class_role),
  public.leave_classroom(uuid),public.delete_classroom(uuid),public.update_note(uuid,int,text,text,boolean,boolean),public.reorder_note_pages(uuid,int,uuid[]),
  public.save_pdf_project(uuid,int,text,text,text,int,int,uuid[],text) from public,anon;
grant execute on function public.create_classroom(text,text,text,text),public.make_invite(uuid,int,int),public.revoke_invite(uuid),
  public.redeem_invite(text),public.transfer_classroom(uuid,uuid),public.set_member_role(uuid,uuid,public.class_role),
  public.leave_classroom(uuid),public.delete_classroom(uuid),public.update_note(uuid,int,text,text,boolean,boolean),public.reorder_note_pages(uuid,int,uuid[]),
  public.save_pdf_project(uuid,int,text,text,text,int,int,uuid[],text) to authenticated;
