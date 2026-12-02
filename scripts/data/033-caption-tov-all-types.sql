-- Spec 033 (US3), one-off and safe to re-run: Caption and TOV apply to every task type.
-- Sets the fields' "All types" switch and adds an optional link (via_all_types) for each type
-- that has none. Existing links — and the requirements on them (a Post before C-Review) — stay.
-- Run after `prisma db push` adds task_type_fields.via_all_types.
begin;

update task_fields
   set options = coalesce(options, '{}'::jsonb) || '{"all_types": true}'::jsonb
 where name_en in ('Caption', 'TOV') and retired_at is null;

insert into task_type_fields (type_label, field_id, required_from, position, via_all_types)
select ct.label, f.id, null, f.position, true
  from task_fields f
 cross join content_types ct
 where f.name_en in ('Caption', 'TOV') and f.retired_at is null
on conflict (type_label, field_id) do nothing;

commit;
