#!/usr/bin/env python3
"""
鲸打细算 · 本地小服务器
- 托管静态页面
- 把浏览器的 AI 请求转发给 OpenAI 兼容接口，顺手解决 CORS
- 可选：从同目录 .env 读取 AI_API_KEY / AI_BASE_URL / AI_MODEL

用法:
    python3 server.py                  # http://127.0.0.1:4173
    python3 server.py --port 8080
    python3 server.py --no-open
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import webbrowser
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
DEFAULT_PORT = 4173
MAX_BODY = 256 * 1024


def load_dotenv() -> None:
    """只读取本目录的 .env，不碰外面项目的配置。"""
    path = BASE_DIR / ".env"
    if not path.exists():
        return
    try:
        for raw in path.read_text(encoding="utf-8").splitlines():
            line = raw.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, value = line.split("=", 1)
            key = key.strip()
            value = value.strip().strip('"').strip("'")
            if key and key not in os.environ:
                os.environ[key] = value
    except Exception as exc:  # pragma: no cover
        print(f"读取 .env 失败：{exc}", file=sys.stderr)


def env_ai() -> dict:
    key = os.environ.get("AI_API_KEY") or os.environ.get("DEEPSEEK_API_KEY") or ""
    base = os.environ.get("AI_BASE_URL") or "https://api.deepseek.com/v1"
    model = os.environ.get("AI_MODEL") or "deepseek-chat"
    return {"key": key.strip(), "base": base.strip(), "model": model.strip()}


def proxy_url(base: str) -> str:
    base = base.rstrip("/")
    if base.endswith("/chat/completions"):
        return base
    return f"{base}/chat/completions"


class Handler(SimpleHTTPRequestHandler):
    server_version = "JingBudget/1.0"

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(BASE_DIR), **kwargs)

    def end_headers(self):
        if self.path.endswith((".html", ".js", ".css", ".webmanifest")):
            self.send_header("Cache-Control", "no-store, max-age=0")
        self.send_header("X-Content-Type-Options", "nosniff")
        super().end_headers()

    def log_message(self, fmt, *args):  # quieter logs
        if self.path.startswith("/api/"):
            print(f"[api] {self.command} {self.path} -> {args[1] if len(args) > 1 else ''}")
        elif self.command != "GET":
            print(f"[{self.command}] {self.path}")

    def do_OPTIONS(self):  # noqa: N802
        self.send_response(204)
        self.send_header("Allow", "GET, POST, OPTIONS")
        self.end_headers()

    def translate_path(self, path):  # noqa: N802
        # 不把 .env / .git / server.py 这类文件当静态资源发出去
        clean = urllib.parse.unquote(str(path).split("?", 1)[0])
        parts = [part for part in clean.split("/") if part]
        if any(part.startswith(".") for part in parts) or (parts and parts[0] in {"server.py", "__pycache__"}):
            return str(BASE_DIR / "__not_found__")
        return super().translate_path(path)

    def do_GET(self):  # noqa: N802
        if self.path.split("?", 1)[0] == "/api/status":
            self.handle_status()
            return
        if self.path.split("?", 1)[0] == "/api/health":
            self.send_json(200, {"ok": True, "time": int(time.time())})
            return
        super().do_GET()

    def do_POST(self):  # noqa: N802
        if self.path.split("?", 1)[0] == "/api/ai":
            self.handle_ai()
            return
        self.send_json(404, {"error": "接口不存在"})

    # ------------------------------------------------------------------ #

    def send_json(self, status: int, payload: dict) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def handle_status(self) -> None:
        ai = env_ai()
        host = ""
        try:
            host = urllib.parse.urlparse(ai["base"]).netloc
        except Exception:
            pass
        self.send_json(200, {
            "ok": True,
            "hasKey": bool(ai["key"]),
            "model": ai["model"] if ai["key"] else "",
            "baseUrlHost": host if ai["key"] else "",
        })

    def read_json(self) -> dict | None:
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            self.send_json(400, {"error": "请求格式不对"})
            return None
        if length <= 0 or length > MAX_BODY:
            self.send_json(413, {"error": "请求内容过大"})
            return None
        try:
            raw = self.rfile.read(length)
            payload = json.loads(raw.decode("utf-8"))
            if not isinstance(payload, dict):
                raise ValueError
            return payload
        except Exception:
            self.send_json(400, {"error": "请求不是合法 JSON"})
            return None

    def handle_ai(self) -> None:
        payload = self.read_json()
        if payload is None:
            return

        env = env_ai()
        key = str(payload.get("apiKey") or "").strip() or env["key"]
        base = str(payload.get("baseUrl") or "").strip() or env["base"]
        model = str(payload.get("model") or "").strip() or env["model"]
        messages = payload.get("messages")

        if not key:
            self.send_json(400, {"error": "还没有配置 API Key，到「我的 → AI 搭子」里填一个吧"})
            return
        if not isinstance(messages, list) or not messages:
            self.send_json(400, {"error": "缺少对话内容"})
            return
        parsed = urllib.parse.urlparse(base)
        if parsed.scheme not in ("http", "https") or not parsed.netloc:
            self.send_json(400, {"error": "接口地址格式不对"})
            return
        if not model:
            self.send_json(400, {"error": "缺少模型名"})
            return

        body = {
            "model": model,
            "messages": messages,
            "temperature": float(payload.get("temperature", 0.65)),
            "max_tokens": int(payload.get("max_tokens", 800)),
            "stream": False,
        }
        data = json.dumps(body, ensure_ascii=False).encode("utf-8")
        request = urllib.request.Request(
            proxy_url(base),
            data=data,
            method="POST",
            headers={
                "Content-Type": "application/json",
                "Authorization": f"Bearer {key}",
                "Accept": "application/json",
                "User-Agent": "JingBudget/1.0",
            },
        )

        try:
            with urllib.request.urlopen(request, timeout=75) as response:
                raw = response.read()
                status = response.status
                content_type = response.headers.get("Content-Type", "")
        except urllib.error.HTTPError as exc:
            raw = exc.read()
            status = exc.code
            content_type = exc.headers.get("Content-Type", "") if exc.headers else ""
        except urllib.error.URLError as exc:
            reason = getattr(exc, "reason", exc)
            self.send_json(502, {"error": f"连不上模型接口：{reason}"})
            return
        except TimeoutError:
            self.send_json(504, {"error": "模型接口超时了，稍后再试"})
            return
        except Exception as exc:  # pragma: no cover
            self.send_json(502, {"error": f"AI 请求失败：{exc}"})
            return

        if status >= 400:
            message = ""
            try:
                parsed_err = json.loads(raw.decode("utf-8", "replace"))
                message = (
                    parsed_err.get("error", {}).get("message")
                    if isinstance(parsed_err.get("error"), dict)
                    else parsed_err.get("error") or parsed_err.get("message") or ""
                )
            except Exception:
                message = raw.decode("utf-8", "replace")[:300]
            self.send_json(status, {"error": message or f"模型接口返回 {status}"})
            return

        try:
            parsed_body = json.loads(raw.decode("utf-8"))
        except Exception:
            preview = raw.decode("utf-8", "replace")[:300]
            self.send_json(502, {"error": f"模型返回的不是 JSON：{preview}"})
            return

        self.send_json(200, parsed_body)


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="鲸打细算本地服务器")
    parser.add_argument("--port", type=int, default=DEFAULT_PORT, help="端口，默认 4173")
    parser.add_argument("--host", default="127.0.0.1", help="监听地址，默认只给本机用")
    parser.add_argument("--no-open", action="store_true", help="启动后不自动打开浏览器")
    return parser.parse_args()


def server_alive(url: str) -> bool:
    try:
        with urllib.request.urlopen(f"{url}/api/health", timeout=1) as response:
            return response.status == 200
    except Exception:
        return False


def main() -> None:
    load_dotenv()
    args = parse_args()
    ai = env_ai()
    url = f"http://{args.host}:{args.port}"
    try:
        server = ThreadingHTTPServer((args.host, args.port), Handler)
    except OSError as exc:
        if server_alive(url):
            print(f"\n  🐳  小鲸已经在跑了：{url}")
            print("  直接打开这个地址就行；要换端口请加 --port 4174\n")
            if not args.no_open:
                webbrowser.open(url)
            raise SystemExit(0)
        print(f"启动失败：{exc}\n端口 {args.port} 可能被占用了，换一个：python3 server.py --port 4174")
        raise SystemExit(1)

    print("\n  🐳  鲸打细算 · 本地账本")
    print(f"  →  {url}")
    if ai["key"]:
        print(f"  AI 已就绪：{ai['model']} @ {urllib.parse.urlparse(ai['base']).netloc}")
    else:
        print("  AI 模式：小鲸本地智能（在网页「我的」里填 Key 即可接大模型）")
    print("  按 Ctrl+C 停止\n")

    if not args.no_open:
        threading.Timer(0.8, lambda: webbrowser.open(url)).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n  小鲸收工，账本已保存。")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
