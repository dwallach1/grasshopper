-- Disk IO: stop rewriting the ~476 kB desk_public_bundle payload when a
-- rebuild produced the same book.
--
-- Measured 2026-12-16: the desk Worker's every-minute session warm rebuilds
-- /bundle/public about 60 times an hour and upserts the whole payload each
-- time. Since 2026-12-09 that one upsert wrote 842 MB of WAL, 75% of all WAL
-- in the database, plus the toast rewrites, full-page images and autovacuum
-- that follow it. Two rebuilds 80 s apart differed only in generated_at and
-- watchdog.summary[*].checked_at, which are both the rebuild clock.
--
-- This BEFORE UPDATE trigger compares the stored and incoming payloads with
-- those two clocks removed. When the rest is identical it keeps the stored
-- payload (so the TOAST value is not rewritten) and moves only generated_at.
-- Readers overlay the generated_at column on the payload
-- (bundle-cache.ts readDeskBundle), so freshness is unchanged. The stored
-- watchdog checked_at then reads as the time the watchdog result last
-- changed, which is never newer than the rebuild.
--
-- No grants change. No table is added. Trading tables are not touched.

create or replace function private.desk_bundle_content(p jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select case
    when p is null or jsonb_typeof(p) <> 'object' then p
    else (
      case
        when jsonb_typeof(p -> 'watchdog' -> 'summary') = 'array' then
          jsonb_set(
            p - 'generated_at',
            '{watchdog,summary}',
            coalesce(
              (
                select jsonb_agg(
                  case when jsonb_typeof(e.value) = 'object' then e.value - 'checked_at' else e.value end
                  order by e.ord
                )
                from jsonb_array_elements(p -> 'watchdog' -> 'summary') with ordinality as e(value, ord)
              ),
              '[]'::jsonb
            )
          )
        else p - 'generated_at'
      end
    )
  end
$$;

comment on function private.desk_bundle_content(jsonb) is
  'Bundle payload without the rebuild clocks (generated_at, watchdog.summary[*].checked_at). Used to detect a rebuild that changed nothing.';

revoke all on function private.desk_bundle_content(jsonb) from public;

create or replace function private.desk_public_bundle_keep_unchanged_payload()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.payload is not null
     and new.payload is not null
     and new.ready is true
     and old.ready is true
     and new.payload is distinct from old.payload
     and private.desk_bundle_content(new.payload) = private.desk_bundle_content(old.payload)
  then
    new.payload := old.payload;
  end if;
  return new;
end;
$$;

comment on function private.desk_public_bundle_keep_unchanged_payload() is
  'Keeps the stored desk_public_bundle payload when a rebuild only moved generated_at and watchdog checked_at, so the TOAST rewrite and its WAL are skipped.';

revoke all on function private.desk_public_bundle_keep_unchanged_payload() from public;

drop trigger if exists desk_public_bundle_keep_unchanged_payload on public.desk_public_bundle;
create trigger desk_public_bundle_keep_unchanged_payload
before update on public.desk_public_bundle
for each row
execute function private.desk_public_bundle_keep_unchanged_payload();
