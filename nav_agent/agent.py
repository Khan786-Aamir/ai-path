"""High-level NavigationAgent orchestrator handling scenes, sessions, errors, and outputs."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from pydantic import ValidationError

from nav_agent.config import Config, load_config
from nav_agent.llm import BaseLLMClient, LLMError, create_llm_client
from nav_agent.logger import JsonLineLogger
from nav_agent.planner import NavigationPlanner, ToolExecutionError
from nav_agent.result import build_error_result, build_result_from_state
from nav_agent.session import SessionData, load_session, save_session
from nav_agent.state import AgentState, ErrorInfo, Scene
from nav_agent.tools import ToolRegistry


class NavigationAgent:
    """Coordinates scene/session loading, LLM planning, schema validation, and logging."""

    def __init__(
        self,
        config: Config | None = None,
        llm_client: BaseLLMClient | None = None,
    ) -> None:
        self.config = config or load_config()
        self._injected_llm = llm_client

    def run(
        self,
        *,
        scene_path: str | Path,
        request: str,
        out_path: str | Path | None = None,
        session_path: str | Path | None = None,
    ) -> dict[str, Any]:
        """Run a navigation request end-to-end and optionally write result JSON and session state."""
        scene_file = Path(scene_path)
        logger: JsonLineLogger | None = None
        scene_id = "unknown"
        existing_session: SessionData | None = None
        state: AgentState | None = None

        try:
            if not isinstance(request, str) or not request.strip():
                raise ValueError("Request string must be non-empty")

            if not scene_file.is_file():
                raise ValueError(f"Scene file does not exist: {scene_file}")

            raw_scene = json.loads(scene_file.read_text(encoding="utf-8"))
            if isinstance(raw_scene, dict) and isinstance(raw_scene.get("id"), str) and raw_scene["id"].strip():
                scene_id = raw_scene["id"].strip()

            scene = Scene.model_validate(raw_scene)
            scene_id = scene.id
            logger = JsonLineLogger.for_run(self.config.logs_dir, scene_id=scene_id)

            if session_path is not None and Path(session_path).is_file():
                existing_session = load_session(session_path)
                constraints = existing_session.constraints.model_copy(deep=True)
                scene_id = constraints.scene_id
                logger.log(
                    "session_loaded",
                    session_path=str(session_path),
                    previous_requests_count=len(existing_session.previous_requests),
                    constraints=constraints.to_constraints_applied_dict(),
                )
            else:
                constraints = scene.to_constraints()

            state = AgentState(
                scene_dir=str(scene_file.resolve().parent),
                request=request,
                constraints=constraints,
            )

        except (json.JSONDecodeError, ValidationError, ValueError, OSError) as exc:
            if logger is None:
                logger = JsonLineLogger.for_run(self.config.logs_dir, scene_id=scene_id)
            logger.log("malformed_input", scene_path=str(scene_file), error=str(exc))
            result = build_error_result(
                scene_id=scene_id,
                request=request if isinstance(request, str) else "",
                error=ErrorInfo(code="MALFORMED_INPUT", message=str(exc)),
                schema_path=self.config.schema_path,
            )
            if out_path is not None:
                self._write_output(out_path, result)
            return result

        try:
            llm_client = self._injected_llm or create_llm_client(self.config)
            registry = ToolRegistry(state, logger)
            planner = NavigationPlanner(
                llm_client=llm_client,
                registry=registry,
                logger=logger,
                max_tool_retries=self.config.llm_max_retries,
            )
            explanation = planner.run(state)
            result = build_result_from_state(
                state,
                explanation=explanation,
                schema_path=self.config.schema_path,
            )
        except ToolExecutionError as exc:
            logger.log("run_error", code="TOOL_FAILURE", error=str(exc))
            result = build_error_result(
                scene_id=state.constraints.scene_id,
                request=request,
                error=ErrorInfo(code="TOOL_FAILURE", message=str(exc)),
                attempts=state.attempts,
                constraints_applied=state.constraints.to_constraints_applied_dict(),
                preference=state.constraints.preference,
                rejected_routes=[r.to_result_dict() for r in state.rejected_routes] or None,
                schema_path=self.config.schema_path,
            )
        except LLMError as exc:
            logger.log("run_error", code="LLM_FAILURE", error=str(exc))
            result = build_error_result(
                scene_id=state.constraints.scene_id,
                request=request,
                error=ErrorInfo(code="LLM_FAILURE", message=str(exc)),
                attempts=state.attempts,
                constraints_applied=state.constraints.to_constraints_applied_dict(),
                preference=state.constraints.preference,
                rejected_routes=[r.to_result_dict() for r in state.rejected_routes] or None,
                schema_path=self.config.schema_path,
            )
        except Exception as exc:  # noqa: BLE001
            logger.log("run_error", code="OTHER", error=str(exc))
            result = build_error_result(
                scene_id=state.constraints.scene_id,
                request=request,
                error=ErrorInfo(code="OTHER", message=str(exc)),
                attempts=state.attempts,
                constraints_applied=state.constraints.to_constraints_applied_dict(),
                preference=state.constraints.preference,
                rejected_routes=[r.to_result_dict() for r in state.rejected_routes] or None,
                schema_path=self.config.schema_path,
            )

        if out_path is not None:
            self._write_output(out_path, result)

        if session_path is not None and result.get("status") != "error":
            save_session(session_path, state, status=result["status"], existing=existing_session)

        return result

    @staticmethod
    def _write_output(out_path: str | Path, payload: dict[str, Any]) -> None:
        target = Path(out_path)
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(json.dumps(payload, indent=2), encoding="utf-8")
