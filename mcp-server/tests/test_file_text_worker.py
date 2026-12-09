"""The reading process: ``file_text_worker.main`` in this process, and
``file_text.extract_in_child`` through a real child process.

A child that should run long is a tiny Python one-liner put in place of the
worker (``WORKER_COMMAND``), so each test states what the child does."""

from __future__ import annotations

import asyncio
import io
import json
import pathlib
import runpy
import sys
import time
import types

import pytest

from tests.file_samples import docx, pdf, w_p, w_t
from turbo_ea_mcp import file_text, file_text_worker
from turbo_ea_mcp.file_text import FileTextError, TextWindow, extract_in_child

MB_512 = 512 * 1024 * 1024
INFINITY = -1


class FakeResource(types.ModuleType):
    """Stands in for ``resource`` so ``main`` never limits the test runner."""

    RLIMIT_AS = 9
    RLIM_INFINITY = INFINITY

    def __init__(self, hard: int = INFINITY) -> None:
        super().__init__("resource")
        self.hard = hard
        self.calls: list[tuple] = []

    def getrlimit(self, which):
        assert which == self.RLIMIT_AS
        return (INFINITY, self.hard)

    def setrlimit(self, which, limits):
        self.calls.append((which, limits))


@pytest.fixture(autouse=True)
def fake_resource(monkeypatch):
    fake = FakeResource()
    monkeypatch.setitem(sys.modules, "resource", fake)
    return fake


def _run(request: bytes) -> dict:
    stdout = io.BytesIO()
    file_text_worker.main(io.BytesIO(request), stdout)
    return json.loads(stdout.getvalue())


def _request(name: str, data: bytes, mime: str = "", offset: int = 0, max_chars: int = 100):
    header = {"name": name, "mime": mime, "offset": offset, "max_chars": max_chars}
    return json.dumps(header).encode() + b"\n" + data


# ── main, in this process ──────────────────────────────────────────────────


class TestMain:
    def test_a_window_of_text(self, fake_resource):
        answer = _run(_request("a.txt", b"hello world", "text/plain", 6, 3))
        assert answer == {
            "ok": True,
            "text": "wor",
            "next_offset": 9,
            "truncated": False,
            "parts": {},
        }
        assert fake_resource.calls == [(9, (MB_512, MB_512))]

    def test_the_type_reaches_the_refusal(self):
        answer = _run(_request("README", b"x", "application/x-thing"))
        assert answer["code"] == "unsupported_format"
        assert answer["message"].startswith("No text can be read from a application/x-thing file.")

    def test_the_bytes_after_the_header_are_the_file(self):
        data = docx(w_p(w_t("one\nline")))
        answer = _run(_request("a.docx", data))
        assert answer["text"] == "one\nline\n"

    def test_parts_are_passed_on(self):
        answer = _run(_request("a.pdf", pdf(["one", "two"])))
        assert answer["parts"] == {"pages": 2}
        assert answer["text"] == "--- page 1 ---\none\n--- page 2 ---\ntwo\n"

    @pytest.mark.parametrize(
        ("name", "data", "code"),
        [
            ("a.doc", b"x", "unsupported_format"),
            ("a.txt", b"", "no_text"),
            ("a.docx", b"not a zip", "extraction_failed"),
        ],
    )
    def test_a_refusal_carries_its_code_and_message(self, name, data, code):
        with pytest.raises(FileTextError) as expected:
            file_text.extract(data, name, "")
        answer = _run(_request(name, data))
        assert answer == {"ok": False, "code": code, "message": expected.value.message}

    def test_running_out_of_memory_is_a_refusal_that_says_so(self, monkeypatch):
        def greedy(*args):
            raise MemoryError

        monkeypatch.setattr(file_text_worker, "extract", greedy)
        assert _run(_request("a.txt", b"x")) == {
            "ok": False,
            "code": "extraction_failed",
            "message": "The file needs more memory to read than this server allows (512 MB).",
        }

    def test_a_parser_running_out_of_memory_is_not_called_damage(self, monkeypatch):
        def greedy(data, budget):
            raise MemoryError

        monkeypatch.setitem(file_text._READERS, "text", greedy)
        assert _run(_request("a.txt", b"x"))["message"].startswith("The file needs more memory")

    @pytest.mark.parametrize(
        "header",
        [
            b"not json",
            b"",
            b"[1, 2]",
            b"null",
            b'{"name": "a.txt", "mime": "", "offset": 0}',
            b'{"name": "a.txt", "mime": "", "offset": "x", "max_chars": 5}',
            b'{"name": "a.txt", "mime": "", "offset": 0, "max_chars": null}',
        ],
    )
    def test_a_malformed_header(self, header, fake_resource):
        assert _run(header + b"\nhello") == {
            "ok": False,
            "code": "extraction_failed",
            "message": "The request to the file reader was malformed.",
        }
        assert fake_resource.calls == [(9, (MB_512, MB_512))]


class TestRunAsAModule:
    def test_python_dash_m_answers_on_stdout(self, monkeypatch):
        stdin = types.SimpleNamespace(buffer=io.BytesIO(_request("a.txt", b"hi")))
        stdout = types.SimpleNamespace(buffer=io.BytesIO())
        monkeypatch.setattr(sys, "stdin", stdin)
        monkeypatch.setattr(sys, "stdout", stdout)
        runpy.run_path(file_text_worker.__file__, run_name="__main__")
        assert json.loads(stdout.buffer.getvalue())["text"] == "hi"


class TestLimitMemory:
    def test_the_limit_applies_to_soft_and_hard(self, fake_resource):
        file_text_worker.limit_memory(1000)
        assert fake_resource.calls == [(9, (1000, 1000))]

    def test_a_lower_hard_limit_already_set_wins(self, monkeypatch):
        fake = FakeResource(hard=600)
        monkeypatch.setitem(sys.modules, "resource", fake)
        file_text_worker.limit_memory(1000)
        assert fake.calls == [(9, (600, 600))]

    def test_a_higher_hard_limit_is_lowered(self, monkeypatch):
        fake = FakeResource(hard=1001)
        monkeypatch.setitem(sys.modules, "resource", fake)
        file_text_worker.limit_memory(1000)
        assert fake.calls == [(9, (1000, 1000))]

    def test_without_the_resource_module_nothing_is_limited(self, monkeypatch):
        monkeypatch.setitem(sys.modules, "resource", None)
        assert file_text_worker.limit_memory(1000) is None


class TestWorkerImports:
    def test_the_worker_imports_only_file_text_of_the_package(self):
        source = pathlib.Path(file_text_worker.__file__).read_text()
        imports = [
            line.strip()
            for line in source.splitlines()
            if line.lstrip().startswith(("import ", "from "))
        ]
        package = [line for line in imports if "turbo_ea_mcp" in line]
        assert package == [
            "from turbo_ea_mcp.file_text import WORKER_MEMORY_BYTES, FileTextError, extract"
        ]


# ── the answer, read in the server ─────────────────────────────────────────


class TestWindowFromAnswer:
    def test_a_window(self):
        output = json.dumps(
            {"ok": True, "text": "t", "next_offset": 4, "truncated": True, "parts": {"p": 1}}
        )
        window = file_text.window_from_answer(0, output.encode())
        assert window == TextWindow(text="t", next_offset=4, truncated=True, parts={"p": 1})

    def test_a_refusal(self):
        output = json.dumps({"ok": False, "code": "no_text", "message": "empty"}).encode()
        with pytest.raises(FileTextError) as caught:
            file_text.window_from_answer(0, output)
        assert (caught.value.code, caught.value.message) == ("no_text", "empty")

    @pytest.mark.parametrize("returncode", [1, -9, None])
    def test_a_failed_process(self, returncode):
        with pytest.raises(FileTextError) as caught:
            file_text.window_from_answer(returncode, b'{"ok": true}')
        assert caught.value.code == "extraction_failed"
        assert caught.value.message == (
            "The file reader stopped unexpectedly; the file may be damaged "
            "or need more memory than this server allows."
        )

    @pytest.mark.parametrize(
        "output", [b"", b"garbage", b"[]", b"5", b'{"ok": false}', b'{"ok": true, "text": "x"}']
    )
    def test_an_unusable_answer(self, output):
        with pytest.raises(FileTextError) as caught:
            file_text.window_from_answer(0, output)
        assert caught.value.code == "extraction_failed"
        assert caught.value.message == "The file reader gave no usable answer."


class TestWorkerEnv:
    def test_only_the_allowlisted_variables_that_are_set(self, monkeypatch):
        for key in file_text.WORKER_ENV_KEYS:
            monkeypatch.delenv(key, raising=False)
        monkeypatch.setenv("PATH", "/bin")
        monkeypatch.setenv("VIRTUAL_ENV", "/venv")
        monkeypatch.setenv("SECRET_KEY", "s3cret")
        monkeypatch.setenv("TURBO_EA_URL", "http://backend")
        assert file_text.worker_env() == {"PATH": "/bin", "VIRTUAL_ENV": "/venv"}

    def test_the_allowlist(self):
        assert file_text.WORKER_ENV_KEYS == (
            "PATH",
            "PYTHONPATH",
            "PYTHONHOME",
            "VIRTUAL_ENV",
            "LD_LIBRARY_PATH",
            "SYSTEMROOT",
        )

    def test_the_command_runs_this_interpreter_on_the_worker_module(self):
        assert file_text.WORKER_COMMAND == (sys.executable, "-m", "turbo_ea_mcp.file_text_worker")


# ── extract_in_child, through a real process ──────────────────────────────


def _child(monkeypatch, code: str) -> list:
    """Run ``python -c code`` as the worker; returns the processes started."""
    monkeypatch.setattr(file_text, "WORKER_COMMAND", (sys.executable, "-c", code))
    started: list = []
    real = asyncio.create_subprocess_exec

    async def spy(*args, **kwargs):
        process = await real(*args, **kwargs)
        started.append((args, kwargs, process))
        return process

    monkeypatch.setattr(file_text.asyncio, "create_subprocess_exec", spy)
    return started


SLEEPER = "import time; time.sleep(60)"


class TestExtractInChild:
    @pytest.mark.asyncio
    async def test_a_text_file(self):
        window = await extract_in_child(b"hello world", "a.txt", "text/plain", 6, 3)
        assert window == TextWindow(text="wor", next_offset=9, truncated=False, parts={})

    @pytest.mark.asyncio
    async def test_a_refusal(self):
        with pytest.raises(FileTextError) as caught:
            await extract_in_child(b"x", "old.doc", "application/msword", 0, 10)
        assert caught.value.code == "unsupported_format"
        assert caught.value.message.startswith("No text can be read from a .doc file.")

    @pytest.mark.asyncio
    async def test_the_child_gets_the_header_then_the_bytes_and_no_stderr(self, monkeypatch):
        started = _child(
            monkeypatch,
            "import sys, json; head = sys.stdin.buffer.readline(); rest = sys.stdin.buffer.read();"
            "print(json.dumps({'ok': True, 'text': head.decode() + '|' + rest.decode(),"
            " 'next_offset': None, 'truncated': False, 'parts': {}}))",
        )
        window = await extract_in_child(b"BYTES", "n.txt", "text/plain", 2, 7)
        assert window.text == (
            '{"name": "n.txt", "mime": "text/plain", "offset": 2, "max_chars": 7}\n|BYTES'
        )
        ((_, kwargs, process),) = started
        assert kwargs["stdin"] == asyncio.subprocess.PIPE
        assert kwargs["stdout"] == asyncio.subprocess.PIPE
        assert kwargs["stderr"] == asyncio.subprocess.DEVNULL
        assert kwargs["env"] == file_text.worker_env()
        assert process.returncode == 0

    @pytest.mark.asyncio
    async def test_the_server_secrets_stay_out_of_the_child(self, monkeypatch):
        monkeypatch.setenv("SECRET_KEY", "s3cret")
        monkeypatch.setenv("TURBO_EA_URL", "http://backend")
        monkeypatch.setenv("MCP_WRITES_ENABLED", "true")
        _child(
            monkeypatch,
            "import os, sys, json; sys.stdin.buffer.read();"
            "print(json.dumps({'ok': True, 'text': json.dumps(sorted(os.environ)),"
            " 'next_offset': None, 'truncated': False, 'parts': {}}))",
        )
        window = await extract_in_child(b"", "a.txt", "", 0, 1)
        seen = set(json.loads(window.text))
        assert "SECRET_KEY" not in seen
        assert not {key for key in seen if key.startswith(("TURBO_EA_", "MCP_"))}
        # Python itself may set LC_CTYPE when it coerces the C locale.
        assert seen - {"LC_CTYPE"} <= set(file_text.WORKER_ENV_KEYS)

    @pytest.mark.asyncio
    async def test_a_child_past_the_hard_limit_is_killed(self, monkeypatch):
        monkeypatch.setattr(file_text, "HARD_LIMIT_SECONDS", 0.5)
        started = _child(monkeypatch, SLEEPER)
        began = time.monotonic()
        with pytest.raises(FileTextError) as caught:
            await extract_in_child(b"x", "a.txt", "", 0, 10)
        assert time.monotonic() - began < 10
        assert caught.value.code == "extraction_failed"
        assert caught.value.message == "The file took longer than 0.5 seconds to read."
        process = started[0][2]
        assert process.returncode == -9

    @pytest.mark.asyncio
    async def test_a_non_zero_exit(self, monkeypatch):
        _child(monkeypatch, "import sys; sys.stdin.buffer.read(); sys.exit(3)")
        with pytest.raises(FileTextError) as caught:
            await extract_in_child(b"x", "a.txt", "", 0, 10)
        assert caught.value.message.startswith("The file reader stopped unexpectedly")

    @pytest.mark.asyncio
    @pytest.mark.parametrize("code", ["print('garbage')", "pass"])
    async def test_garbage_or_no_output(self, monkeypatch, code):
        _child(monkeypatch, code)
        with pytest.raises(FileTextError) as caught:
            await extract_in_child(b"x", "a.txt", "", 0, 10)
        assert caught.value.message == "The file reader gave no usable answer."

    @pytest.mark.asyncio
    async def test_cancelling_the_caller_kills_the_child(self, monkeypatch):
        started = _child(monkeypatch, SLEEPER)
        task = asyncio.create_task(extract_in_child(b"x", "a.txt", "", 0, 10))
        while not started:
            await asyncio.sleep(0.01)
        process = started[0][2]
        assert process.returncode is None
        task.cancel()
        with pytest.raises(asyncio.CancelledError):
            await task
        assert process.returncode == -9
