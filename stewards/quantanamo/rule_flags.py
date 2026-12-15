"""Which rank and exit the sheet uses.

The 2026-12-15 holdout did not promote a new default. See
research/EVENT_STUDY.md. QUANTANAMO_RANK_RULE and QUANTANAMO_EXIT_RULE can
name a shadow rule. Unset means the live sheet order and the lot's own line.
"""
from __future__ import annotations

import os

DEFAULT_RANK = "live"
DEFAULT_EXIT = "structural"


def _choice(name: str, default: str) -> str:
    value = os.environ.get(name, "").strip().lower()
    return value or default


def rank_rule() -> str:
    return _choice("QUANTANAMO_RANK_RULE", DEFAULT_RANK)


def exit_rule() -> str:
    return _choice("QUANTANAMO_EXIT_RULE", DEFAULT_EXIT)
