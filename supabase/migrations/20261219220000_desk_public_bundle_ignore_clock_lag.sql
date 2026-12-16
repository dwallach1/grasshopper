-- Disk IO follow-up: watchdog.summary[*].ontology_freshness.lag_hours is
-- round(hours since the last ontology proposer run, 1) whenever no newer
-- evidence is waiting, so it ticks every 6 minutes on its own. Two rebuilds
-- 67 s apart on 2026-12-16 differed only in lag_hours (0.3 -> 0.4) plus the
-- two rebuild clocks, and that rewrote the whole ~476 kB payload.
--
-- Ignore lag_hours and sector_gaps.oldest_age_hours (also clock-derived) when
-- deciding whether a rebuild changed the book. The stored values then read as
-- of the last rebuild that changed something else. No grants change.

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
                  case
                    when jsonb_typeof(e.value) = 'object' then
                      case
                        when jsonb_typeof(e.value -> 'ontology_freshness') = 'object' then
                          jsonb_set(
                            e.value - 'checked_at',
                            '{ontology_freshness}',
                            case
                              when jsonb_typeof(e.value -> 'ontology_freshness' -> 'sector_gaps') = 'object' then
                                jsonb_set(
                                  (e.value -> 'ontology_freshness') - 'lag_hours',
                                  '{sector_gaps}',
                                  (e.value -> 'ontology_freshness' -> 'sector_gaps') - 'oldest_age_hours'
                                )
                              else (e.value -> 'ontology_freshness') - 'lag_hours'
                            end
                          )
                        else e.value - 'checked_at'
                      end
                    else e.value
                  end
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
  'Bundle payload without clock-derived fields (generated_at, watchdog.summary[*].checked_at, ontology_freshness.lag_hours, sector_gaps.oldest_age_hours). Used to detect a rebuild that changed nothing.';

revoke all on function private.desk_bundle_content(jsonb) from public;
