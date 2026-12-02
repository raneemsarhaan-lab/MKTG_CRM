#!/bin/bash
# Spec 034: a copy of the lab database at about live size, for speed measurements.
#   bash scripts/perf/scale-copy.sh            # builds momentum_scale (420 tasks, ~1,350 comments)
#   bash scripts/perf/scale-copy.sh serve      # also starts a server on it at :3001 (uses the current build)
#   bash scripts/perf/scale-copy.sh drop       # removes the copy
# The lab database (momentum) is never changed.
set -e
BASE="${PG_BASE:-postgresql://momentum:momentum@localhost:5432}"
SRC="$BASE/momentum"; DST="$BASE/momentum_scale"
TMP="$(mktemp -d)"

if [ "$1" = "drop" ]; then psql "$BASE/postgres" -qc "drop database if exists momentum_scale"; exit 0; fi

psql "$BASE/postgres" -qc "drop database if exists momentum_scale" -c "create database momentum_scale"
pg_dump -Fc "$SRC" > "$TMP/lab.dump"
pg_restore -d "$DST" --no-owner "$TMP/lab.dump" 2>/dev/null || true
rm -rf "$TMP"

# Each task four more times (with its comments, attachments and Spaces), then realistic text.
psql "$DST" -v ON_ERROR_STOP=1 -qAt <<'SQL'
create temp table m as select t.id old_id, gen_random_uuid() new_id, g from tasks t cross join generate_series(1,4) g;
do $$
declare skip text[] := array['id','name','parent_task_id','external_id','content_task_id','recurrence_key','media_board'];
declare cols text; sel text;
begin
  select string_agg(quote_ident(column_name), ','), string_agg('t.'||quote_ident(column_name), ',') into cols, sel
    from information_schema.columns where table_name='tasks' and table_schema='public' and not (column_name = any(skip));
  execute format('insert into tasks (id, name, %s) select m.new_id, t.name || '' #'' || m.g, %s from tasks t join m on m.old_id=t.id', cols, sel);
  select string_agg(quote_ident(column_name), ','), string_agg('c.'||quote_ident(column_name), ',') into cols, sel
    from information_schema.columns where table_name='task_comments' and table_schema='public' and column_name not in ('id','task_id');
  execute format('insert into task_comments (id, task_id, %s) select gen_random_uuid(), m.new_id, %s from task_comments c join m on m.old_id=c.task_id', cols, sel);
  select string_agg(quote_ident(column_name), ','), string_agg('c.'||quote_ident(column_name), ',') into cols, sel
    from information_schema.columns where table_name='task_attachments' and table_schema='public' and column_name not in ('id','task_id');
  execute format('insert into task_attachments (id, task_id, %s) select gen_random_uuid(), m.new_id, %s from task_attachments c join m on m.old_id=c.task_id', cols, sel);
  insert into task_spaces (task_id, space_id, added_via) select m.new_id, s.space_id, s.added_via from task_spaces s join m on m.old_id=s.task_id on conflict do nothing;
end $$;
update tasks set description = repeat('Brief for the post: audience, key message, call to action and references. ', 8)
  where description is null or length(description) < 50;
insert into task_comments (id, task_id, author_id, body, created_at)
  select gen_random_uuid(), t.id, (select id from members order by created_at limit 1),
    'Looks good, please adjust the caption and send it to review. ' || g, now()
  from tasks t cross join generate_series(1,3) g;
select 'tasks ' || count(*) from tasks;
SQL

if [ "$1" = "serve" ]; then
  DATABASE_URL="$DST" NOTIFY_SCHEDULER=0 NOTIFY_TICK_SECRET=lab-tick NEXTAUTH_SECRET=lab-secret nohup npx next start -p 3001 > /tmp/next-3001.log 2>&1 &
  echo "serving momentum_scale on http://localhost:3001 (log: /tmp/next-3001.log)"
fi
