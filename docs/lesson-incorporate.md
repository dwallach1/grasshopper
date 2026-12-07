# Lesson incorporate

Daily `research_lessons` stay open until an operator writes them into the playbook stewards already load. The phone is read-only; writes use the existing ledger-operator gate.

## What the desk shows

The operator desk's Book page has a collapsed **Operator review** fold with a **Lessons** list: open rows first, then in-playbook, newest within each group, cap 40. Each card is the lesson once — thesis name, `lesson_type`, regime, summary. On both desks, a tap on a position or thesis opens the Book detail, which lists that thesis's lessons (newest five, **Show all**) and its belief trail, playbook rules in force included. A closed position's detail shows the newest lesson for that thesis and the playbook belief it became (`research_lesson_id`, or the newest playbook rule when that link is missing). The public phone never renders the Operator review fold.

Incorporate renders only on the **local operator desk** (`bun run web:app`). The public Worker never accepts those writes.

## Write path

Signed-in operator → `POST /api/lessons/incorporate` → `public.incorporate_research_lesson` (INVOKER) → `private.incorporate_research_lesson` (DEFINER).

```ts
{ "lesson_id": 37 }
```

```sql
select public.incorporate_research_lesson(37);
```

Each call:

1. Sets `research_lessons.incorporated = true`
2. Inserts `belief_updates` with `meta.kind = 'playbook_rule'` when no playbook row already cites this lesson
3. Returns the existing belief when one already exists (`replayed: true`)

`meta.rules` is the ledger `lesson_type` slug (`structure`, `missed_swing`, …). Rationale is the lesson summary. Prior/new confidence stay null. `meta.source = 'operator_incorporate'` plus `actor_id` is the audit — same playbook table as #50, not a second actions ledger.

A lesson that cites an older one sets `lineage_role` when it is written: `violation` when the rule was broken, `confirmation` when it held, `refinement` when the lesson only narrows it, `rule_cost` when the rule was obeyed and the pass left a qualified winner behind. Name the older lesson in the summary (`lesson 240`). The incorporate call does not change that column. A lesson left without a role is still read as a break. See [`docs/playbook-rules.md`](playbook-rules.md).

`active_playbook_rules` then surfaces every playbook row still in force for that thesis and book. A newer row replaces an older one only when it names that row in `meta.supersedes`, or the older row is withdrawn. Stewards load that before size.

## Retire an open lesson

Incorporate is one disposition. The other is retirement: the lesson leaves the open book and does not become a playbook rule. The row stays.

```sql
select public.retire_research_lesson(142, 'expired_seed');
select public.retire_research_lesson(147, 'superseded', 288);
select public.retire_research_lesson(150, 'killed_by_test', null, 42);
```

`p_reason` is `expired_seed` (no confirming case), `superseded` (the third argument is the later lesson id), or `killed_by_test` (the fourth argument is the strategy test id). A second call with the same disposition returns `replayed: true`. A different disposition raises `already_retired`. An incorporated lesson raises `already_incorporated`. Incorporate of a retired lesson raises `lesson_retired`.

`quantanamo_worker` and `service_role` can execute it. Anon, the public desk, authenticated operators, `oddsborne_worker`, and `bandit_worker` cannot. The call does not write a belief and does not change a rule in force.

A retired lesson is not open. `lesson_compounding` stops counting it. The book line "Learned, not yet in the playbook" names how many lessons are still open after two weeks, and the oldest ones that never came back.

## Public phone

Read-only. `desk-public-rest` `/bundle/public` already selects `lessons` (`PUBLIC_KEYS` includes `lessons`). The pulse also needs `beliefs`, `candidates`, `positions`, and the nested pm/meme position bags — those keys are already on `/bundle/public`. Worker deploy ≠ Edge Function deploy. This change does not need a function redeploy unless those keys are missing on a stale function.

`POST /api/desk` stays 405. Anon cannot execute the incorporate RPC.

## Live path (Quantanamo)

Applied. `public.incorporate_research_lesson` is INVOKER over `private.incorporate_research_lesson` (DEFINER). Unique index `belief_updates_playbook_lesson_idx` keeps one playbook row per lesson. Anon execute is revoked. Missing lesson raises `lesson_not_found`. Do not incorporate from the phone.
