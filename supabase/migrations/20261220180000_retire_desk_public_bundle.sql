-- Retire desk_public_bundle: the Postgres-cached UI blob.
--
-- The public desk used to rebuild one ~476 kB jsonb row about 60 times an hour
-- (the Worker's every-minute warm cron), which was ~75% of all disk writes on
-- this project. The desk now reads raw rows through desk-public-rest GET /raw,
-- caches them at the Cloudflare edge, and derives every view in the browser.
-- /bundle (legacy v1/v2 pages) is computed on read and never stored.
--
-- ============================ DEPLOY ORDER ==================================
-- This migration is DESTRUCTIVE. Do not apply it until steps 1-3 are done.
--   1. Deploy the edge function desk-public-rest from main (adds /raw; no longer
--      reads or writes desk_public_bundle or calls claim_desk_public_refresh).
--   2. Deploy the grasshopper-desk Worker from main (bun run desk:deploy). The
--      deploy removes the cron trigger; confirm in the Cloudflare dashboard
--      that grasshopper-desk has no Cron Triggers left.
--   3. Verify for ~10 minutes:
--        curl -sI https://grasshopper-desk.davidwallach2.workers.dev/api/desk/raw   -> 200, ETag, X-Desk-Cache
--        curl -s  https://grasshopper-desk.davidwallach2.workers.dev/api/desk >/dev/null -> 200
--        select n_tup_ins, n_tup_upd from pg_stat_user_tables where relname = 'desk_public_bundle';
--      The two counters must stay flat.
--   4. Apply this file (apply_migration with $file:), copy it to
--      /workspace/desk-migrations/.
-- ===========================================================================
--
-- No grants change for any other object. desk_public_reader was never granted
-- this table. Trading tables are not touched.

drop trigger if exists desk_public_bundle_keep_unchanged_payload on public.desk_public_bundle;
drop function if exists private.desk_public_bundle_keep_unchanged_payload();
drop function if exists private.desk_bundle_content(jsonb);
drop function if exists public.claim_desk_public_refresh(text);
drop table if exists public.desk_public_bundle;
