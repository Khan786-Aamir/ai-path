"""Shared pytest fixtures for offline PathPilot AI tests."""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from nav_agent.config import DEFAULT_SCHEMA_PATH, Config
from nav_agent.result import validate_result_schema
from tests.stub_llm import OfflineRuleBasedStubLLM

PROJECT_ROOT = Path(__file__).resolve().parent.parent
DATASETS_DIR = PROJECT_ROOT / "datasets"


@pytest.fixture
def test_config(tmp_path: Path) -> Config:
    """Return an isolated Config writing logs to tmp_path and using the stub LLM."""
    return Config(
        llm_provider="stub",
        llm_base_url="http://localhost:11434/v1",
        llm_model="stub",
        llm_api_key="",
        logs_dir=tmp_path / "logs",
        schema_path=DEFAULT_SCHEMA_PATH,
    )


@pytest.fixture
def stub_llm() -> OfflineRuleBasedStubLLM:
    """Return a fresh rule-based offline stub LLM."""
    return OfflineRuleBasedStubLLM()


@pytest.fixture
def schema_checker():
    """Return a callable that validates any result dict against schema/result.schema.json."""
    def _check(payload: dict) -> None:
        validate_result_schema(payload, schema_path=DEFAULT_SCHEMA_PATH)

    return _check


@pytest.fixture
def case_a_path() -> Path:
    return DATASETS_DIR / "case_a.json"


@pytest.fixture
def case_b_path() -> Path:
    return DATASETS_DIR / "case_b.json"


@pytest.fixture
def case_c_path() -> Path:
    return DATASETS_DIR / "case_c.json"
