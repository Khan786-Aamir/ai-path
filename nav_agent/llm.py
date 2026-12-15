"""OpenAI-compatible and Ollama LLM client abstraction."""

from __future__ import annotations

import json
import time
from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from typing import Any

from openai import OpenAI

from nav_agent.config import Config


class LLMError(RuntimeError):
    """Raised when the configured LLM provider fails after retries."""


@dataclass
class ToolCall:
    """Normalized tool call returned by an LLM."""

    id: str
    name: str
    arguments: dict[str, Any]


@dataclass
class LLMResponse:
    """Normalized response from an LLM chat completion."""

    content: str | None = None
    tool_calls: list[ToolCall] = field(default_factory=list)
    raw_message: dict[str, Any] = field(default_factory=dict)


class BaseLLMClient(ABC):
    """Abstract interface for tool-calling LLM providers."""

    @abstractmethod
    def chat(
        self,
        messages: list[dict[str, Any]],
        tools: list[dict[str, Any]],
    ) -> LLMResponse:
        """Send messages and tool definitions, returning normalized assistant content or tool calls."""


def _normalize_ollama_base_url(base_url: str) -> str:
    url = base_url.rstrip("/")
    if not url.endswith("/v1"):
        url = f"{url}/v1"
    return url


def _parse_tool_arguments(raw_args: Any) -> dict[str, Any]:
    if isinstance(raw_args, dict):
        return raw_args
    if not raw_args:
        return {}
    if isinstance(raw_args, str):
        parsed = json.loads(raw_args)
        if not isinstance(parsed, dict):
            raise ValueError("Tool arguments JSON must be an object")
        return parsed
    raise ValueError(f"Unsupported tool argument payload type: {type(raw_args).__name__}")


class OpenAICompatibleClient(BaseLLMClient):
    """LLM client supporting OpenAI-compatible APIs (Groq, OpenAI, etc.) and local Ollama."""

    def __init__(self, config: Config) -> None:
        self.config = config
        if config.llm_provider == "ollama":
            base_url = _normalize_ollama_base_url(config.llm_base_url)
            api_key = config.llm_api_key or "ollama"
        else:
            if not config.llm_api_key:
                raise LLMError(
                    "LLM_API_KEY is required when LLM_PROVIDER is 'openai_compatible'. "
                    "Set it in .env or switch LLM_PROVIDER=ollama / stub."
                )
            base_url = config.llm_base_url
            api_key = config.llm_api_key

        self.client = OpenAI(
            base_url=base_url,
            api_key=api_key,
            timeout=config.llm_timeout_s,
        )

    def chat(
        self,
        messages: list[dict[str, Any]],
        tools: list[dict[str, Any]],
    ) -> LLMResponse:
        last_error: Exception | None = None
        max_attempts = max(1, self.config.llm_max_retries)

        for attempt in range(1, max_attempts + 1):
            try:
                completion = self.client.chat.completions.create(
                    model=self.config.llm_model,
                    messages=messages,  # type: ignore[arg-type]
                    tools=tools,  # type: ignore[arg-type]
                    tool_choice="auto",
                    temperature=0.0,
                )
                msg = completion.choices[0].message
                parsed_calls: list[ToolCall] = []
                raw_tool_calls: list[dict[str, Any]] = []

                if msg.tool_calls:
                    for idx, tc in enumerate(msg.tool_calls):
                        args = _parse_tool_arguments(tc.function.arguments)
                        call_id = tc.id or f"call_{idx}"
                        parsed_calls.append(
                            ToolCall(id=call_id, name=tc.function.name, arguments=args)
                        )
                        raw_tool_calls.append(
                            {
                                "id": call_id,
                                "type": "function",
                                "function": {
                                    "name": tc.function.name,
                                    "arguments": json.dumps(args),
                                },
                            }
                        )

                raw_msg: dict[str, Any] = {
                    "role": "assistant",
                    "content": msg.content or "",
                }
                if raw_tool_calls:
                    raw_msg["tool_calls"] = raw_tool_calls

                return LLMResponse(
                    content=msg.content,
                    tool_calls=parsed_calls,
                    raw_message=raw_msg,
                )
            except Exception as exc:  # noqa: BLE001
                last_error = exc
                if attempt < max_attempts:
                    time.sleep(min(0.5 * attempt, 1.5))

        raise LLMError(f"LLM request failed after {max_attempts} attempt(s): {last_error}")


def create_llm_client(config: Config) -> BaseLLMClient:
    """Instantiate the configured LLM client based on LLM_PROVIDER."""
    provider = config.llm_provider.lower()
    if provider in ("openai_compatible", "openai", "groq"):
        return OpenAICompatibleClient(config)
    if provider == "ollama":
        return OpenAICompatibleClient(config)
    if provider in ("stub", "mock"):
        from tests.stub_llm import OfflineRuleBasedStubLLM

        return OfflineRuleBasedStubLLM()
    raise LLMError(f"Unsupported LLM_PROVIDER: '{config.llm_provider}'")
