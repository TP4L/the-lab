"""ChatGPT (OpenAI) and Grok (xAI). xAI serves the same Responses API shape."""
import os

from openai import OpenAI


def _ask(client: OpenAI, model: str, system: str, question: str) -> str:
    return client.responses.create(model=model, instructions=system, input=question).output_text


def ask_chatgpt(system: str, question: str) -> str:
    client = OpenAI(timeout=50.0, max_retries=0)
    return _ask(client, os.environ.get("OPENAI_MODEL", "gpt-6.2-sol"), system, question)


def ask_grok(system: str, question: str) -> str:
    client = OpenAI(api_key=os.environ["XAI_API_KEY"], base_url="https://api.x.ai/v1",
                    timeout=50.0, max_retries=0)
    return _ask(client, os.environ.get("XAI_MODEL", "grok-4.7"), system, question)
