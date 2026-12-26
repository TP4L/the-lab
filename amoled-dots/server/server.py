"""Small relay between the board and the three APIs. Keeps the keys off the device.

GET  /     the phone page that relays for the board over Bluetooth

POST /ask    {"bot": "claude" | "chatgpt" | "grok", "question": "..."}
POST /voice?bot=claude   body: 16 kHz 16-bit mono audio
Header: X-Device-Token
"""
import hmac
import json
import os
import sys
import unicodedata
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

SYSTEM = ("Your answer is shown on a tiny round watch-sized screen. "
          "Reply in plain ASCII text, no markdown, under 250 characters.")
MAX_REPLY = 300


def load_env(path: Path = Path(__file__).with_name(".env")) -> None:
    if not path.exists():
        return
    for line in path.read_text().splitlines():
        key, sep, value = line.strip().partition("=")
        if sep and not key.startswith("#") and value.strip():
            os.environ.setdefault(key.strip(), value.strip())


load_env()

import claude_bot  # noqa: E402  (imported after .env so model overrides apply)
import openai_bots  # noqa: E402

BOTS = {
    "claude": ("ANTHROPIC_API_KEY", claude_bot.ask),
    "chatgpt": ("OPENAI_API_KEY", openai_bots.ask_chatgpt),
    "grok": ("XAI_API_KEY", openai_bots.ask_grok),
}


def to_screen(text: str) -> str:
    """The board's built-in font only draws ASCII."""
    for fancy, plain in {"\u2019": "'", "\u2018": "'", "\u201c": '"', "\u201d": '"',
                         "\u2014": "-", "\u2013": "-", "\u00d7": "x"}.items():
        text = text.replace(fancy, plain)
    text = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode()
    text = " ".join(text.split())
    return text if len(text) <= MAX_REPLY else text[:MAX_REPLY - 3] + "..."


class Handler(BaseHTTPRequestHandler):
    timeout = 15

    def reply(self, status: int, answer: str, **extra) -> None:
        body = json.dumps({"answer": answer, **extra}).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self) -> None:
        if self.path != "/":
            return self.reply(404, "Unknown path")
        body = Path(__file__).with_name("phone.html").read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self) -> None:
        url = urlsplit(self.path)
        if url.path not in ("/ask", "/voice"):
            return self.reply(404, "Unknown path")
        token = self.headers.get("X-Device-Token", "")
        if not hmac.compare_digest(token.encode(), os.environ["DEVICE_TOKEN"].encode()):
            return self.reply(401, "Wrong device token")
        voice = url.path == "/voice"
        try:
            length = int(self.headers.get("Content-Length", 0))
            if not 0 < length <= (400_000 if voice else 2000):
                raise ValueError
            body = self.rfile.read(length)
            if voice:
                bot = parse_qs(url.query)["bot"][0]
            else:
                data = json.loads(body)
                bot, question = data["bot"], str(data["question"])[:500]
            key_name, ask = BOTS[bot]
        except (ValueError, KeyError, TypeError):
            return self.reply(400, "Bad request")
        if not os.environ.get(key_name):
            return self.reply(200, f"Not set up: add {key_name} to the server's .env")
        extra = {}
        try:
            if voice:
                import voice as speech  # needs faster-whisper
                question = speech.transcribe(body[:len(body) // 2 * 2])[:500]
                if not question:
                    return self.reply(200, "I didn't hear anything. Hold the dot and speak.")
                extra["heard"] = to_screen(question)
            answer = to_screen(ask(SYSTEM, question))
        except Exception as error:  # show something on the screen, log the detail here
            print(f"{bot} failed: {error!r}", file=sys.stderr)
            return self.reply(502, f"{bot} request failed. See server log.")
        self.reply(200, answer or "(empty reply)", **extra)

if __name__ == "__main__":
    if os.environ.get("DEVICE_TOKEN", "change-me").startswith("change-me"):
        sys.exit("Set DEVICE_TOKEN in server/.env first.")
    port = int(os.environ.get("PORT", 8787))
    try:
        import voice
        print("Loading the speech model...")
        voice.load()
    except Exception as error:
        print(f"Voice is off: {error!r}", file=sys.stderr)
    print(f"Listening on port {port}")
    ThreadingHTTPServer(("0.0.0.0", port), Handler).serve_forever()
