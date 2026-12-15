"""JSON-line structured logger for agent tool calls, validations, retries, and decisions."""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any


class JsonLineLogger:
    """Writes one structured JSON object per line to a .jsonl log file."""

    def __init__(self, log_path: Path) -> None:
        self.log_path = log_path
        self.log_path.parent.mkdir(parents=True, exist_ok=True)
        self.events: list[dict[str, Any]] = []

    @classmethod
    def for_run(cls, logs_dir: Path, scene_id: str = "unknown") -> JsonLineLogger:
        """Create a logger with a unique timestamped filename in logs_dir."""
        ts = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S_%fZ")
        safe_id = "".join(ch if ch.isalnum() or ch in ("-", "_") else "_" for ch in scene_id) or "unknown"
        return cls(logs_dir / f"nav_run_{safe_id}_{ts}.jsonl")

    def log(self, event: str, **fields: Any) -> dict[str, Any]:
        """Append a structured JSON line event to memory and disk."""
        record: dict[str, Any] = {
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "event": event,
            **fields,
        }
        self.events.append(record)
        with self.log_path.open("a", encoding="utf-8") as fh:
            fh.write(json.dumps(record, ensure_ascii=False) + "\n")
        return record
