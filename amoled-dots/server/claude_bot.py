import os

import anthropic

MODEL = os.environ.get("CLAUDE_MODEL", "claude-opus-5-6")


def ask(system: str, question: str) -> str:
    client = anthropic.Anthropic(timeout=50.0, max_retries=0)
    response = client.beta.messages.create(
        model=MODEL,
        max_tokens=4000,
        system=system,
        output_config={"effort": "low"},
        # If a safety check declines the request, let the API retry it on another model.
        betas=["server-side-fallback-2026-07-01"],
        fallbacks="default",
        messages=[{"role": "user", "content": question}],
    )
    if response.stop_reason == "refusal":
        return "Claude declined that one."
    return "".join(block.text for block in response.content if block.type == "text")
