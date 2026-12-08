"""The process that opens an uploaded file: ``python -m turbo_ea_mcp.file_text_worker``.

``file_text.extract_in_child`` starts one per file. It reads one line of JSON
(``name``, ``mime``, ``offset``, ``max_chars``) and then the file's bytes to
the end of its input, and writes one JSON object: ``{"ok": true, "text",
"next_offset", "truncated", "parts"}`` or ``{"ok": false, "code",
"message"}``.

It imports nothing of the server but ``file_text``, and its environment holds
none of the server's settings, so a parser that a hostile document subverts
finds no secret here. Before it reads anything it caps its own address space;
the server kills it at the hard time limit.
"""

from __future__ import annotations

import json
import sys

from turbo_ea_mcp.file_text import WORKER_MEMORY_BYTES, FileTextError, extract

_MALFORMED = "The request to the file reader was malformed."
_OUT_OF_MEMORY = (
    "The file needs more memory to read than this server allows "
    f"({WORKER_MEMORY_BYTES // (1024 * 1024)} MB)."
)


def limit_memory(limit: int) -> None:
    """Cap this process's address space at ``limit`` bytes, or at the hard
    limit already set when that is lower. Not available on Windows."""
    try:
        import resource
    except ImportError:
        return
    hard = resource.getrlimit(resource.RLIMIT_AS)[1]
    if hard != resource.RLIM_INFINITY:
        limit = min(limit, hard)
    resource.setrlimit(resource.RLIMIT_AS, (limit, limit))


def _answer(stdin) -> dict:
    limit_memory(WORKER_MEMORY_BYTES)
    try:
        header = json.loads(stdin.readline())
        request = (
            str(header["name"]),
            str(header["mime"]),
            int(header["offset"]),
            int(header["max_chars"]),
        )
    except (ValueError, KeyError, TypeError):
        return {"ok": False, "code": "extraction_failed", "message": _MALFORMED}
    name, mime, offset, max_chars = request
    try:
        window = extract(stdin.read(), name, mime, offset, max_chars)
    except FileTextError as exc:
        return {"ok": False, "code": exc.code, "message": exc.message}
    except MemoryError:
        return {"ok": False, "code": "extraction_failed", "message": _OUT_OF_MEMORY}
    return {
        "ok": True,
        "text": window.text,
        "next_offset": window.next_offset,
        "truncated": window.truncated,
        "parts": window.parts,
    }


def main(stdin, stdout) -> None:
    """Answer the one request on ``stdin`` (a binary stream) on ``stdout``."""
    stdout.write(json.dumps(_answer(stdin)).encode())
    stdout.flush()


if __name__ == "__main__":
    main(sys.stdin.buffer, sys.stdout.buffer)
