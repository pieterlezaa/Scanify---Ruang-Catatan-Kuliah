create function app_private.role_in(room uuid) returns public.class_role
language sql stable security definer set search_path='' as $$
  select role from public.classroom_members where classroom_id=room and user_id=(select auth.uid())
$$;
create function app_private.manage(room uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select coalesce(app_private.role_in(room) in ('owner','admin'),false)
$$;
create function app_private.write_class(room uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select coalesce(app_private.role_in(room) in ('owner','admin','member'),false)
  and exists(select 1 from public.classrooms where id=room and not is_archived)
$$;
create function app_private.own_course(course uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.courses where id=course and owner_id=(select auth.uid()))
$$;
create function app_private.see_profile(person uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select person=(select auth.uid()) or exists(
    select 1 from public.classroom_members theirs join public.classroom_members mine using(classroom_id)
    where theirs.user_id=person and mine.user_id=(select auth.uid()))
$$;
create function app_private.see_note(note uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.notes n join public.meetings m on m.id=n.meeting_id
    where n.id=note and n.deleted_at is null
    and (app_private.own_course(m.course_id) or
      (app_private.role_in(m.classroom_id) is not null and
       (n.status='ready' or n.owner_id=(select auth.uid()) or app_private.manage(m.classroom_id)))))
$$;
create function app_private.edit_note(note uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.notes n join public.meetings m on m.id=n.meeting_id
    where n.id=note and n.deleted_at is null and
    (app_private.own_course(m.course_id) or
    (app_private.write_class(m.classroom_id) and (n.owner_id=(select auth.uid()) or app_private.manage(m.classroom_id)))))
$$;
create function app_private.see_project(project uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.pdf_projects p where p.id=project and
  ((p.classroom_id is null and p.owner_id=(select auth.uid())) or app_private.role_in(p.classroom_id) is not null))
$$;
create function app_private.edit_project(project uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.pdf_projects p where p.id=project and
    ((p.classroom_id is null and p.owner_id=(select auth.uid())) or
    (app_private.write_class(p.classroom_id) and (p.owner_id=(select auth.uid()) or app_private.manage(p.classroom_id)))))
$$;

grant select on public.profiles,public.courses,public.classrooms,public.classroom_members,public.meetings,
  public.notes,public.note_pages,public.pdf_projects,public.pdf_project_pages,public.pdf_exports,
  public.comments,public.notifications,public.activity_logs,public.user_settings,public.favorites to authenticated;
grant update(full_name,username,university,study_program) on public.profiles to authenticated;
grant insert(name,course_code,lecturer,description,color),update(name,course_code,lecturer,description,color),delete on public.courses to authenticated;
grant update(name,course_code,lecturer,description,visibility,is_archived) on public.classrooms to authenticated;
grant select(id,classroom_id,created_by,expires_at,max_uses,usage_count,is_active,created_at) on public.classroom_invites to authenticated;
grant insert(course_id,classroom_id,title,meeting_number,meeting_date,description),
  update(title,meeting_number,meeting_date,description),delete on public.meetings to authenticated;
grant insert(meeting_id,title,description,status) on public.notes to authenticated;
grant insert(classroom_id,title,description,page_size,orientation,margin,image_quality,settings),delete on public.pdf_projects to authenticated;
grant insert(note_id,content),update(content),delete on public.comments to authenticated;
grant update(is_read) on public.notifications to authenticated;
grant update(theme,default_image_quality,default_pdf_page_size,notification_preferences) on public.user_settings to authenticated;
grant insert(note_id),delete on public.favorites to authenticated;

create policy profile_read on public.profiles for select to authenticated using (app_private.see_profile(id));
create policy profile_edit on public.profiles for update to authenticated using (id=(select auth.uid())) with check (id=(select auth.uid()));
create policy own_course on public.courses for all to authenticated using (owner_id=(select auth.uid())) with check (owner_id=(select auth.uid()));
create policy class_read on public.classrooms for select to authenticated using (app_private.role_in(id) is not null);
create policy class_edit on public.classrooms for update to authenticated using (owner_id=(select auth.uid())) with check (owner_id=(select auth.uid()));
create policy roster_read on public.classroom_members for select to authenticated using (app_private.role_in(classroom_id) is not null);
create policy invites_read on public.classroom_invites for select to authenticated using (app_private.manage(classroom_id));
create policy meeting_read on public.meetings for select to authenticated
  using (app_private.own_course(course_id) or app_private.role_in(classroom_id) is not null);
create policy meeting_insert on public.meetings for insert to authenticated
  with check (created_by=(select auth.uid()) and (app_private.own_course(course_id) or app_private.write_class(classroom_id)));
create policy meeting_update on public.meetings for update to authenticated
  using (app_private.own_course(course_id) or (app_private.write_class(classroom_id) and (created_by=(select auth.uid()) or app_private.manage(classroom_id))));
create policy meeting_delete on public.meetings for delete to authenticated
  using (app_private.own_course(course_id) or (app_private.write_class(classroom_id) and app_private.manage(classroom_id)));
create policy note_read on public.notes for select to authenticated
  using (deleted_at is null and exists(select 1 from public.meetings m where m.id=meeting_id
    and (status='ready' or owner_id=(select auth.uid()) or app_private.manage(m.classroom_id))));
create policy note_insert on public.notes for insert to authenticated
  with check (owner_id=(select auth.uid()) and exists(select 1 from public.meetings m where m.id=meeting_id
    and (app_private.own_course(m.course_id) or app_private.write_class(m.classroom_id))));
create policy page_read on public.note_pages for select to authenticated using (app_private.see_note(note_id));
create policy project_read on public.pdf_projects for select to authenticated
  using ((classroom_id is null and owner_id=(select auth.uid())) or app_private.role_in(classroom_id) is not null);
create policy project_insert on public.pdf_projects for insert to authenticated
  with check (owner_id=(select auth.uid()) and (classroom_id is null or app_private.write_class(classroom_id)));
create policy project_delete on public.pdf_projects for delete to authenticated using (app_private.edit_project(id));
create policy project_page_read on public.pdf_project_pages for select to authenticated
  using (app_private.see_project(project_id) and exists(select 1 from public.note_pages p where p.id=note_page_id));
create policy export_read on public.pdf_exports for select to authenticated using (app_private.see_project(project_id));
create policy comment_read on public.comments for select to authenticated using (app_private.see_note(note_id));
create policy comment_insert on public.comments for insert to authenticated
  with check (user_id=(select auth.uid()) and app_private.see_note(note_id) and exists(
    select 1 from public.notes n join public.meetings m on m.id=n.meeting_id where n.id=note_id
    and (app_private.own_course(m.course_id) or app_private.write_class(m.classroom_id))));
create policy comment_update on public.comments for update to authenticated
  using (user_id=(select auth.uid()) and exists(
    select 1 from public.notes n join public.meetings m on m.id=n.meeting_id where n.id=note_id
    and (app_private.own_course(m.course_id) or app_private.write_class(m.classroom_id))));
create policy comment_delete on public.comments for delete to authenticated
  using (exists(select 1 from public.notes n join public.meetings m on m.id=n.meeting_id where n.id=note_id and
    (app_private.own_course(m.course_id) or (app_private.write_class(m.classroom_id) and
     (user_id=(select auth.uid()) or app_private.manage(m.classroom_id))))));
create policy notification_read on public.notifications for select to authenticated using (recipient_id=(select auth.uid()));
create policy notification_update on public.notifications for update to authenticated using (recipient_id=(select auth.uid()));
create policy activity_read on public.activity_logs for select to authenticated using (app_private.role_in(classroom_id) is not null);
create policy settings_owner on public.user_settings for all to authenticated using (user_id=(select auth.uid())) with check (user_id=(select auth.uid()));
create policy favorite_read on public.favorites for select to authenticated using (user_id=(select auth.uid()));
create policy favorite_insert on public.favorites for insert to authenticated with check (user_id=(select auth.uid()) and app_private.see_note(note_id));
create policy favorite_delete on public.favorites for delete to authenticated using (user_id=(select auth.uid()));

revoke execute on all functions in schema app_private from public, anon, authenticated;
grant execute on function app_private.role_in(uuid),app_private.manage(uuid),app_private.write_class(uuid),app_private.own_course(uuid),
  app_private.see_profile(uuid),app_private.see_note(uuid),app_private.edit_note(uuid),app_private.see_project(uuid),app_private.edit_project(uuid)
  to authenticated;
