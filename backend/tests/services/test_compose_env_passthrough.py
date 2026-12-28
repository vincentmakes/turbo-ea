"""Docker Compose passes every environment variable the containers read.

Compose uses ``.env`` only to fill in ``docker-compose.yml``: a variable
reaches a container when that service's ``environment:`` block names it, and is
silently ignored otherwise. ``MCP_WRITES_ENABLED=false``, the documented switch
that turns off every MCP write tool, did nothing on a Compose install that way.

The names are collected from the source (``ast`` for the backend and the MCP
server, the entrypoint script in the ``Dockerfile`` for the edge nginx) and
compared with the compose file in both directions, together with the defaults:
an empty number crashes ``int("")`` at start and an empty switch reads as off.
"""

from __future__ import annotations

import ast
import functools
import re
from collections.abc import Mapping
from dataclasses import dataclass, field
from pathlib import Path

import pytest
import yaml

from tests.app_source import dotted_name

pytestmark = pytest.mark.source_scan

ROOT = Path(__file__).resolve().parents[3]

# ── What compose does not pass, or passes with a default of its own ────────
# name → reason. An entry nothing needs any more fails its test.

BACKEND_NOT_PASSED: dict[str, str] = {
    "I18N_EN_DIR": "developer override; the image carries the files at /app/i18n/en",
    "SEED_SECURITY": "demo helper for an existing database; SEED_DEMO covers it",
}
MCP_NOT_PASSED: dict[str, str] = {
    "TURBO_EA_EMAIL": "sign-in of a local --stdio run, never of the container",
    "TURBO_EA_USERNAME": "sign-in of a local --stdio run, never of the container",
    "TURBO_EA_PASSWORD": "sign-in of a local --stdio run, never of the container",
}
NGINX_NOT_PASSED: dict[str, str] = {
    "NGINX_HTTP_PORT": "compose maps the host port to 8080, so another port is unreachable",
    "NGINX_SERVER_NAME": "derived from TURBO_EA_PUBLIC_URL, documented nowhere",
    "NGINX_FORWARDED_PROTO": "derived from TURBO_EA_PUBLIC_URL, documented nowhere",
}

# "file: expression" of a read whose name is not a literal.
BACKEND_COMPUTED_NAMES: dict[str, str] = {}
MCP_COMPUTED_NAMES: dict[str, str] = {
    "file_text.py: key": "WORKER_ENV_KEYS: process variables (PATH, ...) for the reader process",
}

BACKEND_OWN_DEFAULT: dict[str, str] = {
    "POSTGRES_HOST": "the db service, not localhost",
    "POSTGRES_PASSWORD": "required in .env",
    "SECRET_KEY": "required in .env",
    "ENVIRONMENT": "production; a checkout runs in development",
    "AI_SEARCH_PROVIDER": "names the provider an empty value falls back to",
    "TRUST_PROXY_HEADERS": "on behind the bundled nginx, as the image sets it",
}
MCP_OWN_DEFAULT: dict[str, str] = {
    "TURBO_EA_URL": "the backend service, not localhost",
    "MCP_PUBLIC_URL": "the address behind the bundled nginx",
    "SECRET_KEY": "required in .env",
}


# ── The collector ──────────────────────────────────────────────────────────


@dataclass(frozen=True)
class Read:
    name: str
    where: str  # "file:line"
    kind: str  # "int", "bool" or "str"
    default: object  # None: read without one, or not a constant


@dataclass
class Collected:
    reads: list[Read] = field(default_factory=list)
    computed: dict[str, str] = field(default_factory=dict)  # "file: expression" → "file:line"

    @property
    def names(self) -> set[str]:
        return {read.name for read in self.reads}


@dataclass(frozen=True)
class Helper:
    """A function that reads the variable one of its parameters names."""

    params: tuple[str, ...]
    name_param: str
    kind: str


_NO_ARG = ast.Constant(None)
_KINDS = {"int", "bool"}


def _is_environ(node: ast.AST) -> bool:
    return (dotted_name(node) or "").rsplit(".", 1)[-1] == "environ"


def _name_and_default(node: ast.AST) -> tuple[ast.expr, ast.expr] | None:
    """The name and default expressions when ``node`` reads a variable directly."""
    if isinstance(node, ast.Subscript) and _is_environ(node.value):
        return node.slice, _NO_ARG
    if isinstance(node, ast.Compare) and any(_is_environ(c) for c in node.comparators):
        return node.left, _NO_ARG
    if not isinstance(node, ast.Call):
        return None
    func = node.func
    of_environ = isinstance(func, ast.Attribute) and _is_environ(func.value)
    if not of_environ and (dotted_name(func) or "").rsplit(".", 1)[-1] != "getenv":
        return None
    keywords = {kw.arg: kw.value for kw in node.keywords}
    name = node.args[0] if node.args else keywords.get("key")
    if name is None:  # os.environ.copy(), .items(): the whole environment
        return node, _NO_ARG
    return name, node.args[1] if len(node.args) > 1 else keywords.get("default", _NO_ARG)


def _parents(tree: ast.AST) -> dict[ast.AST, ast.AST]:
    return {child: node for node in ast.walk(tree) for child in ast.iter_child_nodes(node)}


def _enclosing_function(node: ast.AST, parents: Mapping[ast.AST, ast.AST]):
    while node in parents:
        node = parents[node]
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            return node
    return None


def _kind(node: ast.AST, parents: Mapping[ast.AST, ast.AST]) -> str:
    """``int(<read>)`` is a number, ``<read>.lower() in (...)`` a switch."""
    parent = parents.get(node)
    while isinstance(parent, (ast.Attribute, ast.Call)):
        if isinstance(parent, ast.Call) and dotted_name(parent.func) in ("int", "float"):
            return "int"
        node, parent = parent, parents.get(parent)
    if isinstance(parent, ast.Compare) and parent.left is node:
        return "bool"
    return "str"


def _constants(tree: ast.Module) -> dict[str, object]:
    found: dict[str, object] = {}
    for node in tree.body:
        if isinstance(node, ast.Assign):
            targets: list[ast.expr] = node.targets
        elif isinstance(node, ast.AnnAssign) and node.value is not None:
            targets = [node.target]
        else:
            continue
        value = _value(node.value, found)
        for target in targets:
            if isinstance(target, ast.Name) and value is not None:
                found[target.id] = value
    return found


def _value(node: ast.expr | None, constants: Mapping[str, object]) -> object:
    """A literal, a module constant or an f-string of those; else ``None``."""
    if isinstance(node, ast.Constant):
        return node.value
    if isinstance(node, ast.Name):
        return constants.get(node.id)
    if isinstance(node, ast.JoinedStr):
        parts = [
            _value(part.value if isinstance(part, ast.FormattedValue) else part, constants)
            for part in node.values
        ]
        return None if None in parts else "".join(str(part) for part in parts)
    return None


def collect(sources: Mapping[str, str]) -> Collected:
    """Every variable the given files (name → source) read from the environment."""
    trees = {path: ast.parse(text) for path, text in sources.items()}
    parents = {path: _parents(tree) for path, tree in trees.items()}
    out = Collected()
    helpers: dict[str, Helper] = {}

    def add(path: str, node: ast.AST, name: ast.expr, default: object, kind: str) -> None:
        where = f"{path}:{node.lineno}"  # type: ignore[attr-defined]
        if isinstance(name, ast.Constant) and isinstance(name.value, str):
            out.reads.append(Read(name.value, where, kind, default))
        else:
            out.computed[f"{path}: {ast.unparse(name)}"] = where

    for path, tree in trees.items():
        constants = _constants(tree)
        for node in ast.walk(tree):
            read = _name_and_default(node)
            if read is None:
                # The mapping itself, handed on or walked: any name could be read.
                if _is_environ(node) and not _is_inside_a_read(node, parents[path]):
                    add(path, node, node, None, "str")  # type: ignore[arg-type]
                continue
            name, default = read
            function = _enclosing_function(node, parents[path])
            if function is not None and isinstance(name, ast.Name):
                args = function.args
                params = tuple(a.arg for a in [*args.posonlyargs, *args.args, *args.kwonlyargs])
                if name.id in params:
                    returns = dotted_name(function.returns) if function.returns else None
                    kind = returns if returns in _KINDS else "str"
                    helpers[function.name] = Helper(params, name.id, kind)
                    continue
            add(path, node, name, _value(default, constants), _kind(node, parents[path]))

    for path, tree in trees.items():
        constants = _constants(tree)
        for node in ast.walk(tree):
            if not isinstance(node, ast.Call):
                continue
            helper = helpers.get((dotted_name(node.func) or "").rsplit(".", 1)[-1])
            if helper is None:
                continue
            given = dict(zip(helper.params, node.args, strict=False))
            given |= {kw.arg: kw.value for kw in node.keywords if kw.arg}
            name = given.get(helper.name_param, node)
            add(path, node, name, _value(given.get("default"), constants), helper.kind)
    return out


def _is_inside_a_read(node: ast.AST, parents: Mapping[ast.AST, ast.AST]) -> bool:
    """Whether this ``environ`` is the one inside a read already counted."""
    parent = parents.get(node)
    if isinstance(parent, ast.Attribute):
        if parent.attr == "environ":
            return True
        parent = parents.get(parent)
    return isinstance(parent, ast.AST) and _name_and_default(parent) is not None


def _tree(directory: Path) -> dict[str, str]:
    return {
        path.relative_to(directory).as_posix(): path.read_text(encoding="utf-8")
        for path in sorted(directory.rglob("*.py"))
    }


def collect_shell(script: str) -> Collected:
    """``${NAME:-default}`` reads of a shell script. A default the script works
    out itself (``$public_host``) is not a constant."""
    out = Collected()
    for match in re.finditer(r"\$\{([A-Z][A-Z0-9_]*):?-([^}]*)\}", script):
        name, default = match.groups()
        line = script.count("\n", 0, match.start()) + 1
        out.reads.append(
            Read(name, f"entrypoint:{line}", "str", None if "$" in default else default)
        )
    return out


# ── The compose file ───────────────────────────────────────────────────────

_REFERENCE = re.compile(r"^\$\{([A-Z][A-Z0-9_]*)(?:(:?[-?])(.*))?\}$", re.DOTALL)


@dataclass(frozen=True)
class Passed:
    variable: str | None  # the .env name; None for a fixed value
    operator: str  # ":-", "-", ":?" or "" (nothing, or a fixed value)
    default: str


def compose_environment(service: str) -> dict[str, Passed]:
    compose = yaml.safe_load((ROOT / "docker-compose.yml").read_text(encoding="utf-8"))
    passed = {}
    for name, raw in compose["services"][service]["environment"].items():
        match = _REFERENCE.match(str(raw))
        if match:
            passed[name] = Passed(match[1], match[2] or "", match[3] or "")
        else:
            passed[name] = Passed(None, "", str(raw))
    return passed


@dataclass(frozen=True)
class Service:
    name: str
    collected: Collected
    not_passed: dict[str, str]
    computed_names: dict[str, str]
    own_default: dict[str, str]
    # The nginx script: it also uses names without a default (${NAME}).
    script: str = ""


def _nginx_entrypoint() -> str:
    text = (ROOT / "Dockerfile").read_text(encoding="utf-8")
    body = text.split("RUN cat <<'EOF' > /usr/local/bin/turboea-nginx-entrypoint\n", 1)[1]
    return body.split("\nEOF\n", 1)[0]


SERVICE_NAMES = ("backend", "mcp-server", "nginx")


@functools.cache
def _services() -> dict[str, Service]:
    """Read on first use, never while pytest imports this module: a mutation run
    imports it before it leaves these tests out, and its ``app/`` is mutmut's
    copy, many times the size (``test_conftest_mutation.py`` holds that)."""
    script = _nginx_entrypoint()
    services = (
        Service(
            "backend",
            collect(_tree(ROOT / "backend" / "app")),
            BACKEND_NOT_PASSED,
            BACKEND_COMPUTED_NAMES,
            BACKEND_OWN_DEFAULT,
        ),
        Service(
            "mcp-server",
            collect(_tree(ROOT / "mcp-server" / "turbo_ea_mcp")),
            MCP_NOT_PASSED,
            MCP_COMPUTED_NAMES,
            MCP_OWN_DEFAULT,
        ),
        Service("nginx", collect_shell(script), NGINX_NOT_PASSED, {}, {}, script),
    )
    assert tuple(service.name for service in services) == SERVICE_NAMES
    return {service.name: service for service in services}


@pytest.fixture(params=SERVICE_NAMES)
def service(request: pytest.FixtureRequest) -> Service:
    return _services()[request.param]


# ── The guard ──────────────────────────────────────────────────────────────


def test_every_variable_the_code_reads_is_passed(service: Service):
    passed = compose_environment(service.name)
    missing = {
        f"{read.name} (read at {read.where})"
        for read in service.collected.reads
        if read.name not in passed and read.name not in service.not_passed
    }
    assert not missing, (
        f"docker-compose.yml does not pass these to `{service.name}`, so setting them in .env "
        "does nothing. Add `NAME: ${NAME:-<the code's default>}` to its environment block:\n  "
        + "\n  ".join(sorted(missing))
    )


def test_no_variable_name_escapes_the_collector(service: Service):
    unknown = {
        f"{where} reads {key.split(': ', 1)[1]}"
        for key, where in service.collected.computed.items()
        if key not in service.computed_names
    }
    assert not unknown, (
        "a variable name that is not a literal cannot be checked against docker-compose.yml:\n  "
        + "\n  ".join(sorted(unknown))
    )


def test_every_passed_variable_is_read(service: Service):
    """The reverse: NVD_API_KEY was passed for a scanner removed long before."""
    unread = {
        name
        for name in compose_environment(service.name)
        if name not in service.collected.names and f"${{{name}}}" not in service.script
    }
    assert not unread, f"docker-compose.yml passes `{service.name}` variables nothing reads"


def test_no_exemption_is_stale(service: Service):
    passed = compose_environment(service.name)
    names = service.collected.names
    assert set(service.not_passed) <= names, "exempt, but no longer read"
    assert not set(service.not_passed) & set(passed), "exempt, but passed"
    assert set(service.computed_names) <= set(service.collected.computed)
    assert set(service.own_default) <= set(passed)
    needless = {
        name
        for name in service.own_default
        if not _default_mismatches(service.collected, {name: passed[name]})
    }
    assert not needless, "listed with a default of its own, but it is the code's"


def _is_on(value: object) -> bool:
    return str(value).strip().lower() in ("1", "true", "yes", "on")


def _default_mismatches(collected: Collected, passed: Mapping[str, Passed]) -> list[str]:
    """Where the value compose passes for an unset variable is not the code's default."""
    found = []
    for read in collected.reads:
        given = passed.get(read.name)
        if given is None:
            continue
        if read.kind in _KINDS and (given.operator != ":-" or not given.default):
            found.append(f"{read.name}: an empty value reaches the code ({read.where})")
            continue
        default = "" if read.default is None else read.default
        same = (
            _is_on(given.default) == _is_on(default)
            if read.kind == "bool"
            else given.default == str(default)
        )
        if not same or given.operator == ":?":
            found.append(f"{read.name}: {given.default!r}, the code {default!r} ({read.where})")
    return found


def test_compose_repeats_the_codes_defaults(service: Service):
    passed = {
        name: given
        for name, given in compose_environment(service.name).items()
        if name not in service.own_default
    }
    assert _default_mismatches(service.collected, passed) == []


def test_a_number_or_switch_never_arrives_empty():
    """Also where compose has a default of its own (TRUST_PROXY_HEADERS)."""
    for service in _services().values():
        passed = compose_environment(service.name)
        for read in service.collected.reads:
            if read.kind in _KINDS and read.name in passed:
                assert passed[read.name].operator == ":-", read.name
                assert passed[read.name].default, read.name


def test_env_example_lists_every_variable_compose_reads():
    compose = (ROOT / "docker-compose.yml").read_text(encoding="utf-8")
    example = (ROOT / ".env.example").read_text(encoding="utf-8")
    listed = set(re.findall(r"^#?\s*([A-Z][A-Z0-9_]*)=", example, re.MULTILINE))
    read = set(re.findall(r"(?<!\$)\$\{([A-Z][A-Z0-9_]*)", compose))
    assert read - listed == set()


# ── The collector's own cases ──────────────────────────────────────────────


def _one(source: str) -> tuple[str, str, object]:
    collected = collect({"m.py": source})
    assert not collected.computed
    (read,) = collected.reads
    return read.name, read.kind, read.default


@pytest.mark.parametrize(
    "source, expected",
    [
        ('os.getenv("A")', ("A", "str", None)),
        ('getenv("A", "x")', ("A", "str", "x")),
        ('os.environ.get("A", default="x")', ("A", "str", "x")),
        ('environ["A"]', ("A", "str", None)),
        ('"A" in os.environ', ("A", "str", None)),
        ('N = int(os.getenv("A", "5"))', ("A", "int", "5")),
        ('N = max(1, int(os.environ.get("A", "5")))', ("A", "int", "5")),
        ('B = os.getenv("A", "true").lower() in ("1", "true")', ("A", "bool", "true")),
        ('D = "x"\nV = os.getenv("A", D).strip()', ("A", "str", "x")),
        ('P: str = "p"\nV = os.getenv("A", f"u/{P}/j")', ("A", "str", "u/p/j")),
        ('V = os.getenv("A", compute())', ("A", "str", None)),
    ],
)
def test_the_collector_reads_a_literal_name(source, expected):
    assert _one(source) == expected


HELPER = """
def flag(name: str, default: bool) -> bool:
    raw = os.environ.get(name)
    return default if raw is None else raw == "true"
"""


@pytest.mark.parametrize("call", ['flag("A", True)', 'config.flag(default=True, name="A")'])
def test_the_collector_follows_a_helper_into_other_files(call):
    collected = collect({"config.py": HELPER, "user.py": f"X = {call}"})
    assert collected.reads == [Read("A", "user.py:1", "bool", True)]
    assert not collected.computed


@pytest.mark.parametrize(
    "source, key",
    [
        ("\nos.getenv(key)", "m.py: key"),
        ('\nos.environ["A" + suffix]', "m.py: 'A' + suffix"),
        ("\nrun(env=os.environ)", "m.py: os.environ"),
        ("\nos.environ.copy()", "m.py: os.environ.copy()"),
        (HELPER + "flag(NAME, True)", "m.py: NAME"),
    ],
)
def test_the_collector_reports_a_name_it_cannot_read(source, key):
    collected = collect({"m.py": source})
    assert collected.reads == []
    line = source.count("\n") + 1
    assert collected.computed == {key: f"m.py:{line}"}


def test_the_shell_collector_keeps_only_constant_defaults():
    script = 'a="${NAME_A:-x}"\nb="${NAME_B:-$a}"\nc="${a:-lower}${NAME_C}"\n'
    assert collect_shell(script).reads == [
        Read("NAME_A", "entrypoint:1", "str", "x"),
        Read("NAME_B", "entrypoint:2", "str", None),
    ]


@pytest.mark.parametrize(
    "read, given, ok",
    [
        (Read("A", "m", "int", "5"), Passed("A", ":-", "5"), True),
        (Read("A", "m", "int", "5"), Passed("A", ":-", "6"), False),
        (Read("A", "m", "int", "5"), Passed("A", ":-", ""), False),
        (Read("A", "m", "int", "5"), Passed("A", "-", "5"), False),
        (Read("A", "m", "bool", True), Passed("A", ":-", "true"), True),
        (Read("A", "m", "bool", ""), Passed("A", ":-", "false"), True),
        (Read("A", "m", "bool", "true"), Passed("A", ":-", "false"), False),
        (Read("A", "m", "str", None), Passed("A", ":-", ""), True),
        (Read("A", "m", "str", "x"), Passed("A", ":-", ""), False),
        (Read("A", "m", "str", ""), Passed("A", ":?", "set it"), False),
    ],
)
def test_the_default_check(read, given, ok):
    assert (_default_mismatches(Collected([read]), {"A": given}) == []) is ok
