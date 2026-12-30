"""One door to the language model. The provider is chosen by settings, never in code that uses it.

anthropic  ANTHROPIC_API_KEY
openai     OPENAI_API_KEY, and DOCMASTER_AI_BASE_URL for any OpenAI-compatible service
"""
import json
import os
import threading
from typing import TypeVar

from pydantic import BaseModel, ValidationError

from .config import settings
from .errors import DocError

T = TypeVar("T", bound=BaseModel)
DEFAULT_MODEL = {"anthropic": "claude-opus-5-6"}


class Usage:
    def __init__(self):
        self.calls = self.input = self.output = 0
        self._lock = threading.Lock()

    def add(self, i: int, o: int) -> None:
        with self._lock:
            self.calls, self.input, self.output = self.calls + 1, self.input + i, self.output + o

    def dict(self) -> dict:
        return {"calls": self.calls, "input_tokens": self.input, "output_tokens": self.output}


def ready() -> bool:
    return LLM().ready


class LLM:
    """`ask` returns a validated object of the given type, or raises a DocError the user can understand.

    `choice` is what an administrator picked on the website: {"provider", "model"}. Keys only come from the environment.
    """

    def __init__(self, usage: Usage | None = None, choice: dict | None = None):
        self.usage = usage or Usage()
        s, c = settings(), choice or {}
        self.provider = c.get("provider") or s.provider
        self.model = c.get("model") or (s.model if self.provider == s.provider else "") or DEFAULT_MODEL.get(self.provider, "")

    @property
    def ready(self) -> bool:
        key = {"anthropic": "ANTHROPIC_API_KEY", "openai": "OPENAI_API_KEY"}.get(self.provider)
        return bool(key and os.environ.get(key) and self.model)

    def spent(self) -> dict:
        return {**self.usage.dict(), "model": self.model}

    def ask(self, system: str, context: str, request: str, shape: type[T], effort: str = "medium", max_tokens: int = 32000) -> T:
        if not self.ready:
            raise DocError("no_ai", "The AI is not set up yet. An administrator needs to add the AI key.")
        last = None
        for _ in range(2):
            raw = self._call(system, context, request, shape.model_json_schema(), effort, max_tokens)
            try:
                return shape.model_validate_json(raw)
            except ValidationError as e:
                last = e
        raise DocError("ai_format", "The AI gave an answer that could not be used. Please try again.") from last

    def _call(self, system, context, request, schema, effort, max_tokens) -> str:
        return (self._anthropic if self.provider == "anthropic" else self._openai)(system, context, request, schema, effort, max_tokens)

    def _anthropic(self, system, context, request, schema, effort, max_tokens) -> str:
        import anthropic
        client = anthropic.Anthropic(timeout=240, max_retries=1)
        content = ([{"type": "text", "text": context, "cache_control": {"type": "ephemeral"}}] if context else []) + [{"type": "text", "text": request}]
        try:
            with client.beta.messages.stream(
                model=self.model, max_tokens=max_tokens,
                betas=["server-side-fallback-2026-07-01"], fallbacks="default",
                system=[{"type": "text", "text": system, "cache_control": {"type": "ephemeral"}}],
                messages=[{"role": "user", "content": content}],
                output_config={"effort": effort, "format": {"type": "json_schema", "schema": schema}},
            ) as stream:
                r = stream.get_final_message()
        except anthropic.AuthenticationError as e:
            raise DocError("ai_key", "The AI key was not accepted. An administrator needs to check it.") from e
        except anthropic.RateLimitError as e:
            raise DocError("ai_busy", "The AI is busy right now. Please try again in a minute.") from e
        except anthropic.APIStatusError as e:
            if "credit balance" in str(e).lower():
                raise DocError("ai_credit", "The AI account has run out of credit. An administrator needs to top it up.") from e
            raise DocError("ai_error", "The AI service returned an error. Please try again.") from e
        except anthropic.APIConnectionError as e:
            raise DocError("ai_error", "The AI service could not be reached. Please try again.") from e
        self.usage.add(r.usage.input_tokens + (r.usage.cache_read_input_tokens or 0) + (r.usage.cache_creation_input_tokens or 0), r.usage.output_tokens)
        if r.stop_reason == "refusal":
            raise DocError("ai_refused", "The AI declined this request.")
        if r.stop_reason == "max_tokens":
            raise DocError("too_long", "This request is too large for one go. Ask for it in smaller parts.")
        if r.stop_reason != "end_turn":
            return ""
        return "".join(b.text for b in r.content if b.type == "text")

    def _openai(self, system, context, request, schema, effort, max_tokens) -> str:
        import openai
        client = openai.OpenAI(base_url=settings().ai_base_url or None, timeout=240, max_retries=1)
        try:
            r = client.chat.completions.create(
                model=self.model, max_completion_tokens=max_tokens,
                messages=[{"role": "system", "content": system}, {"role": "user", "content": f"{context}\n\n{request}".strip()}],
                response_format={"type": "json_schema", "json_schema": {"name": "answer", "schema": schema, "strict": True}},
            )
        except openai.AuthenticationError as e:
            raise DocError("ai_key", "The AI key was not accepted. An administrator needs to check it.") from e
        except openai.RateLimitError as e:
            raise DocError("ai_busy", "The AI is busy, or its account has no credit left. Please try again in a minute.") from e
        except openai.OpenAIError as e:
            raise DocError("ai_error", "The AI service returned an error. Please try again.") from e
        if r.usage:
            self.usage.add(r.usage.prompt_tokens, r.usage.completion_tokens)
        choice = r.choices[0]
        if choice.finish_reason == "length":
            raise DocError("too_long", "This request is too large for one go. Ask for it in smaller parts.")
        if getattr(choice.message, "refusal", None):
            raise DocError("ai_refused", "The AI declined this request.")
        return choice.message.content or ""


def as_json(value) -> str:
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))
