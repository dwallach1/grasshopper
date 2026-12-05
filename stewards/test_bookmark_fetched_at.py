"""A bookmark pull must move fetched_at for every id, including ones already stored."""
from __future__ import annotations

import base64
import importlib.util
import os
import re
import subprocess
import sys
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
CLASSIFY_PATH = HERE / "quantanamo" / "classify.py"
EMIT_PATH = HERE / "quantanamo" / "emit_b64.py"

_CONFLICT = re.compile(
    r"ON\s+CONFLICT\s*\(\s*id\s*\)\s+DO\s+UPDATE\s+SET\s+(.+?)\s+RETURNING\b",
    re.IGNORECASE | re.DOTALL,
)
_RETURN = """SELECT ins.id
FROM ins
WHERE NOT EXISTS (SELECT 1 FROM already a WHERE a.id = ins.id);"""


def load_module(name: str, path: Path):
    spec = importlib.util.spec_from_file_location(name, path)
    if spec is None or spec.loader is None:
        raise RuntimeError(path)
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module
    spec.loader.exec_module(module)
    return module


def conflict_columns(sql: str) -> list[str]:
    match = _CONFLICT.search(sql)
    if match is None:
        raise AssertionError("bookmark insert does not update fetched_at on id conflict")
    assignment = match.group(1).strip().rstrip(",")
    parts: list[str] = []
    buf: list[str] = []
    depth = 0
    for ch in assignment:
        if ch == "(":
            depth += 1
        elif ch == ")":
            depth -= 1
        if ch == "," and depth == 0:
            parts.append("".join(buf))
            buf = []
            continue
        buf.append(ch)
    parts.append("".join(buf))
    columns = []
    for part in parts:
        name, rhs = (piece.strip() for piece in part.split("=", 1))
        if rhs.replace(" ", "") not in {"now()", "excluded.fetched_at"}:
            raise AssertionError(f"fetched_at update uses {rhs}, not now() or excluded.fetched_at")
        columns.append(name.strip('"'))
    return columns


def sql_contains_id(sql: str, bookmark_id: str) -> bool:
    if bookmark_id in sql:
        return True
    for blob in re.findall(r"decode\('([^']+)', 'base64'\)", sql):
        try:
            raw = base64.b64decode(blob).decode()
        except (ValueError, UnicodeDecodeError):
            continue
        if bookmark_id in raw:
            return True
    return False


def apply_pull(existing: dict, posts: list[dict], sql: str):
    """Apply the conflict clause the SQL actually emits."""
    columns = conflict_columns(sql)
    if sql.count("ON CONFLICT (id)") != 1:
        raise AssertionError("expected one id conflict clause")
    insert_list = sql.split("ON CONFLICT", 1)[0]
    if "classification_output" not in insert_list:
        raise AssertionError("new rows are inserted without classification_output")
    out = {key: dict(value) for key, value in existing.items()}
    inserted = []
    for post in posts:
        pid = str(post["id"])
        if pid in out:
            for column in columns:
                if column == "fetched_at":
                    out[pid]["fetched_at"] = "pulled"
                else:
                    out[pid][column] = "overwritten"
            continue
        if not sql_contains_id(sql, pid):
            raise AssertionError(f"{pid} was not inserted")
        inserted.append(pid)
        out[pid] = {
            "fetched_at": "pulled",
            "text": post.get("text") or "",
            "classification_output": {"inserted": True},
            "classification_model": "inserted",
            "market_score": "inserted",
        }
    # DO UPDATE returns updated rows too. The statement keeps RETURNING
    # insert-only so a duplicate is not treated as a new classification.
    if _RETURN not in sql:
        returned = [str(post["id"]) for post in posts]
    else:
        returned = list(inserted)
    return out, inserted, returned, columns


def post(bookmark_id: str, text: str) -> dict:
    return {
        "id": bookmark_id,
        "author_id": "42",
        "created_at": "2026-12-01T15:00:00Z",
        "text": text,
    }


class BookmarkFetchedAt(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.classify = load_module("classify", CLASSIFY_PATH)
        cls.emit = load_module("emit_b64", EMIT_PATH)

    def sql_for(self, posts: list[dict]) -> list[tuple[str, str]]:
        classify_sql, _, _, _ = self.classify.emit_sql(posts, "page")
        emit_sql, _, _, _ = self.emit.emit_b64_sql(posts)
        return [("classify.py", classify_sql), ("emit_b64.py", emit_sql)]

    def test_all_duplicate_pull_advances_fetched_at_and_leaves_classification(self) -> None:
        posts = [post("1", "rewritten claim"), post("2", "rewritten other")]
        existing = {
            "1": {
                "fetched_at": "2020-01-01",
                "text": "original claim",
                "classification_output": {"bucket": "supply"},
                "classification_model": "old-model",
                "market_score": 7,
            },
            "2": {
                "fetched_at": "2020-01-01",
                "text": "original other",
                "classification_output": {"bucket": "noise"},
                "classification_model": "old-model",
                "market_score": 3,
            },
        }
        for name, sql in self.sql_for(posts):
            after, inserted, returned, columns = apply_pull(existing, posts, sql)
            self.assertEqual(columns, ["fetched_at"], name)
            self.assertEqual(inserted, [], name)
            self.assertEqual(returned, [], name)
            self.assertEqual(after["1"]["fetched_at"], "pulled", name)
            self.assertEqual(after["1"]["text"], "original claim", name)
            self.assertEqual(after["1"]["classification_output"], {"bucket": "supply"}, name)
            self.assertEqual(after["1"]["classification_model"], "old-model", name)
            self.assertEqual(after["1"]["market_score"], 7, name)
            self.assertEqual(after["2"]["classification_output"], {"bucket": "noise"}, name)
            self.assertEqual(after["2"]["text"], "original other", name)
            self.assertEqual(after["2"]["fetched_at"], "pulled", name)

    def test_mixed_pull_inserts_new_rows_and_touches_existing(self) -> None:
        posts = [post("1", "rewritten claim"), post("3", "brand new $AAPL earnings beat")]
        existing = {
            "1": {
                "fetched_at": "2020-01-01",
                "text": "original claim",
                "classification_output": {"bucket": "supply"},
                "classification_model": "old-model",
                "market_score": 7,
            },
        }
        for name, sql in self.sql_for(posts):
            after, inserted, returned, columns = apply_pull(existing, posts, sql)
            self.assertEqual(columns, ["fetched_at"], name)
            self.assertEqual(inserted, ["3"], name)
            self.assertEqual(returned, ["3"], name)
            self.assertEqual(after["1"]["fetched_at"], "pulled", name)
            self.assertEqual(after["1"]["text"], "original claim", name)
            self.assertEqual(after["1"]["classification_output"], {"bucket": "supply"}, name)
            self.assertEqual(after["1"]["market_score"], 7, name)
            self.assertEqual(after["3"]["text"], "brand new $AAPL earnings beat", name)
            self.assertEqual(after["3"]["classification_output"], {"inserted": True}, name)
            self.assertIn("classification_output", after["3"], name)

    @unittest.skipUnless(os.environ.get("BOOKMARK_TEST_DSN"), "BOOKMARK_TEST_DSN not set")
    def test_postgres_pull_moves_fetched_at_only(self) -> None:
        dsn = os.environ["BOOKMARK_TEST_DSN"]
        duplicate_posts = [post("1", "rewritten claim"), post("2", "rewritten other")]
        mixed_posts = [post("1", "rewritten claim"), post("3", "brand new $MSFT earnings beat")]
        for name, duplicate_sql in self.sql_for(duplicate_posts):
            _, mixed_sql = next(item for item in self.sql_for(mixed_posts) if item[0] == name)
            script = postgres_script(duplicate_sql, mixed_sql)
            proc = subprocess.run(
                ["psql", dsn, "-v", "ON_ERROR_STOP=1", "-f", "-"],
                input=script,
                text=True,
                capture_output=True,
                check=False,
            )
            self.assertEqual(proc.returncode, 0, f"{name}\n{proc.stderr}\n{proc.stdout}")


def capture_returning(sql: str) -> str:
    if _RETURN not in sql:
        raise AssertionError("insert no longer returns only new ids")
    return sql.replace(
        _RETURN,
        """INSERT INTO got(id)
SELECT ins.id
FROM ins
WHERE NOT EXISTS (SELECT 1 FROM already a WHERE a.id = ins.id);""",
        1,
    )


def postgres_script(duplicate_sql: str, mixed_sql: str) -> str:
    return f"""
begin;
create table bookmarks (
  id text primary key,
  author_id text,
  created_at timestamptz,
  fetched_at timestamptz not null,
  text text not null,
  raw_json jsonb not null,
  market_score smallint not null default 0 check (market_score between 0 and 100),
  is_market_related boolean not null default false,
  classification_model text,
  classification_prompt_version text,
  classification_output jsonb,
  classified_at timestamptz,
  constraint bookmarks_classification_complete_check check (
    (classification_model is null and classification_prompt_version is null
      and classification_output is null and classified_at is null)
    or
    (classification_model is not null and classification_prompt_version is not null
      and classification_output is not null and classified_at is not null)
  )
);
create function public.propose_ontology_candidates() returns void
language plpgsql as $$ begin return; end $$;

insert into bookmarks (
  id, fetched_at, text, raw_json, market_score, is_market_related,
  classification_model, classification_prompt_version, classification_output, classified_at
) values
  ('1', '2020-01-01', 'original claim', '{{}}', 7, true,
    'old-model', 'old-prompt', '{{"bucket":"supply"}}', '2020-01-02'),
  ('2', '2020-01-01', 'original other', '{{}}', 3, false,
    'old-model', 'old-prompt', '{{"bucket":"noise"}}', '2020-01-02');

create temp table got (id text);
{capture_returning(duplicate_sql)}
do $$
begin
  if exists (select 1 from got) then
    raise exception 'all-duplicate pull returned ids: %', (select string_agg(id, ',') from got);
  end if;
  if (select text from bookmarks where id = '1') is distinct from 'original claim' then
    raise exception 'duplicate pull changed text';
  end if;
  if (select classification_output->>'bucket' from bookmarks where id = '1') is distinct from 'supply' then
    raise exception 'duplicate pull changed classification';
  end if;
  if (select classification_model from bookmarks where id = '1') is distinct from 'old-model' then
    raise exception 'duplicate pull changed classification_model';
  end if;
  if (select market_score from bookmarks where id = '1') <> 7 then
    raise exception 'duplicate pull changed market_score';
  end if;
  if (select fetched_at from bookmarks where id = '1') <= '2020-06-01'::timestamptz then
    raise exception 'duplicate pull did not advance fetched_at';
  end if;
  if (select fetched_at from bookmarks where id = '2') <= '2020-06-01'::timestamptz then
    raise exception 'duplicate pull did not advance the second fetched_at';
  end if;
  if (select text from bookmarks where id = '2') is distinct from 'original other' then
    raise exception 'duplicate pull changed the second text';
  end if;
end $$;

truncate got;
delete from bookmarks where id = '3';
{capture_returning(mixed_sql)}
do $$
begin
  if (select string_agg(id, ',' order by id) from got) is distinct from '3' then
    raise exception 'mixed pull returned %, expected only the new id', (select string_agg(id, ',') from got);
  end if;
  if (select count(*) from bookmarks where id = '3') <> 1 then
    raise exception 'mixed pull did not insert the new row';
  end if;
  if (select text from bookmarks where id = '3') is distinct from 'brand new $MSFT earnings beat' then
    raise exception 'new row text missing';
  end if;
  if (select classification_output from bookmarks where id = '3') is null then
    raise exception 'new row has no classification';
  end if;
  if (select classification_model from bookmarks where id = '3') is null then
    raise exception 'new row has no classification model';
  end if;
  if (select text from bookmarks where id = '1') is distinct from 'original claim' then
    raise exception 'mixed pull changed stored text';
  end if;
  if (select classification_output->>'bucket' from bookmarks where id = '1') is distinct from 'supply' then
    raise exception 'mixed pull changed stored classification';
  end if;
  if (select market_score from bookmarks where id = '1') <> 7 then
    raise exception 'mixed pull changed stored market_score';
  end if;
  if (select fetched_at from bookmarks where id = '1') <= '2020-06-01'::timestamptz then
    raise exception 'mixed pull did not touch the stored fetched_at';
  end if;
end $$;
rollback;
"""


if __name__ == "__main__":
    unittest.main()
