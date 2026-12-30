from __future__ import annotations

import hashlib
import json
import os
import re
import threading
import time
from pathlib import Path

try:
    import yaml
except ImportError:  # pragma: no cover - PyYAML ships with ComfyUI
    yaml = None

try:
    from aiohttp import web
    from server import PromptServer
except ImportError:  # pragma: no cover - allows importing the resolver in tests
    web = None
    PromptServer = None

try:
    import folder_paths
except ImportError:  # pragma: no cover
    folder_paths = None


WILDCARD_EXTENSIONS = {".txt", ".yaml", ".yml"}
DEFAULT_PROMPT_JSON = '{"version": 1, "sequence": []}'
INDEX_TTL_SECONDS = 15.0
MAX_DEPTH = 24
SAMPLE_LENGTH = 150
TOKEN_PATTERN = re.compile(r"__([^\n]+?)__|\{([^{}\n]*\|[^{}\n]*)\}")
_LIBRARY_LOCK = threading.RLock()
_LIBRARY_CACHE: dict[str, dict] = {}
_FILE_ENTRY_CACHE: dict[tuple, list[dict]] = {}


def _base_dir() -> Path:
    base = Path(__file__).resolve().parents[2]
    if folder_paths is not None:
        try:
            base = Path(folder_paths.base_path).resolve()
        except Exception:
            pass
    return base


def _resolve_folder(folder) -> Path:
    text = str(folder or "").strip()
    if not text:
        raise ValueError("Choose a wildcard folder first.")
    path = Path(text).expanduser()
    if not path.is_absolute():
        path = _base_dir() / path
    try:
        path = path.resolve()
    except OSError as exc:
        raise ValueError(f"Invalid wildcard folder: {text}") from exc
    if not path.exists():
        raise FileNotFoundError(f"Wildcard folder does not exist: {path}")
    if not path.is_dir():
        raise NotADirectoryError(f"Wildcard path is not a folder: {path}")
    if path.parent == path:
        raise ValueError("Choose a wildcard folder inside the filesystem, not the drive root.")
    return path


def empty_library() -> dict:
    return {
        "entries": {},
        "items": [],
        "folders": [],
        "folder": "",
        "count": 0,
        "file_count": 0,
        "signature": "",
        "built_at": time.time(),
    }


def _normalize_key(value) -> str:
    return str(value or "").strip().replace("\\", "/").replace(" ", "-").lower()


def _bool(value) -> bool:
    if isinstance(value, str):
        return value.strip().lower() in {"1", "true", "yes", "on"}
    return bool(value)


def _sha256_text(value: str) -> bytes:
    return hashlib.sha256(value.encode("utf-8")).digest()


def _pick(seed, context: str, count: int) -> int:
    if count <= 1:
        return 0
    digest = _sha256_text(f"{seed}|{context}")
    return int.from_bytes(digest[:8], "big") % count


def _read_text(path: Path, limit: int | None = None) -> str:
    with open(path, "rb") as handle:
        data = handle.read() if limit is None else handle.read(limit)
    for encoding in ("utf-8-sig", "utf-8", "latin-1"):
        try:
            return data.decode(encoding)
        except UnicodeDecodeError:
            continue
    return data.decode("utf-8", errors="replace")


def _sample_text(text: str, limit: int = SAMPLE_LENGTH) -> str:
    text = " ".join(str(text or "").split())
    if len(text) <= limit:
        return text
    return text[: max(0, limit - 1)].rstrip() + "…"


def _txt_choices_from_text(text: str) -> list[str]:
    choices = []
    for raw_line in (text or "").splitlines():
        line = raw_line.strip()
        if line and not line.startswith("#"):
            choices.append(line)
    return choices


def _txt_choices(path: Path) -> list[str]:
    return _txt_choices_from_text(_read_text(path))


def _yaml_choices(value) -> list[str]:
    if not isinstance(value, list):
        value = [value]
    choices = []
    for item in value:
        if item is None:
            continue
        if isinstance(item, str):
            text = item.strip()
        elif isinstance(item, (int, float, bool)):
            text = str(item)
        else:
            text = json.dumps(item, ensure_ascii=False)
        if text:
            choices.append(text)
    return choices


def _flatten_yaml(data, prefix: str = ""):
    if isinstance(data, dict):
        for key, value in data.items():
            next_prefix = f"{prefix}/{key}" if prefix else str(key)
            yield from _flatten_yaml(value, next_prefix)
    elif isinstance(data, list):
        yield prefix, data
    elif data is not None:
        yield prefix, [data]


def _iter_wildcard_files(root: Path):
    paths: list[tuple[str, Path]] = []
    stack: list[tuple[str, str]] = [(str(root), "")]
    while stack:
        directory, prefix = stack.pop()
        try:
            entries = list(os.scandir(directory))
        except OSError:
            continue
        for entry in entries:
            name = entry.name
            if name.startswith(".") or name == "__pycache__":
                continue
            relative = f"{prefix}/{name}" if prefix else name
            try:
                if entry.is_dir(follow_symlinks=False):
                    stack.append((entry.path, relative))
                elif entry.is_file() and os.path.splitext(name)[1].lower() in WILDCARD_EXTENSIONS:
                    paths.append((relative.lower(), Path(entry.path)))
            except OSError:
                continue
    paths.sort(key=lambda item: item[0])
    return [path for _, path in paths]


def _txt_entry(root: Path, path: Path, label: str) -> dict:
    relative = path.relative_to(root)
    key = _normalize_key(relative.with_suffix("").as_posix())
    sample = ""
    try:
        head = _read_text(path, 4096)
        choices = _txt_choices_from_text(head)
        sample = _sample_text(" · ".join(choices[:2]))
    except OSError:
        pass
    return {
        "key": key,
        "source": label,
        "root": str(root),
        "path": relative.as_posix(),
        "kind": "txt",
        "sample": sample,
        "count": None,
    }


def _yaml_entries(root: Path, path: Path, label: str) -> list[dict]:
    if yaml is None:
        return []
    try:
        data = yaml.safe_load(_read_text(path))
    except Exception:
        return []
    relative = path.relative_to(root)
    fallback_key = _normalize_key(relative.with_suffix("").as_posix())
    entries = []
    seen = set()
    for prefix, raw_choices in _flatten_yaml(data):
        key = _normalize_key(prefix) if prefix else fallback_key
        if not key or key in seen:
            continue
        choices = _yaml_choices(raw_choices)
        if not choices:
            continue
        seen.add(key)
        entries.append(
            {
                "key": key,
                "source": label,
                "root": str(root),
                "path": relative.as_posix(),
                "kind": "yaml",
                "sample": _sample_text(" · ".join(choices[:2])),
                "count": len(choices),
                "choices": choices,
            }
        )
    return entries


def discover_roots() -> list[tuple[str, Path]]:
    base = _base_dir()

    custom_roots: list[Path] = []
    if folder_paths is not None:
        try:
            custom_roots = [Path(item) for item in folder_paths.get_folder_paths("custom_nodes")]
        except Exception:
            custom_roots = []
    if not custom_roots:
        custom_roots = [base / "custom_nodes"]

    candidates: list[tuple[str, Path]] = [
        ("models", base / "models" / "wildcards"),
        ("user", base / "user" / "wildcards"),
    ]
    for custom_root in custom_roots:
        try:
            children = sorted(custom_root.iterdir(), key=lambda item: item.name.lower())
        except OSError:
            continue
        for child in children:
            if not child.is_dir():
                continue
            candidates.append((child.name, child / "wildcards"))
            candidates.append((f"{child.name} · custom", child / "custom_wildcards"))
            candidates.append((f"{child.name} · assets", child / "assets" / "wildcards"))

    roots: list[tuple[str, Path]] = []
    seen = set()
    for label, path in candidates:
        try:
            resolved = path.expanduser().resolve()
        except OSError:
            continue
        if resolved in seen or not resolved.is_dir():
            continue
        seen.add(resolved)
        roots.append((label, resolved))
    return roots


def build_library(roots: list[tuple[str, Path]] | None = None) -> dict:
    roots = list(roots) if roots is not None else discover_roots()
    entries: dict[str, dict] = {}
    folders: list[dict] = []
    signature = hashlib.sha256()
    total_files = 0

    for label, root in roots:
        root = Path(root)
        if not root.is_dir():
            continue
        before = len(entries)
        files = _iter_wildcard_files(root)
        for path in files:
            try:
                stat = path.stat()
                relative = path.relative_to(root).as_posix()
                signature.update(f"{root}|{relative}|{stat.st_size}|{stat.st_mtime_ns}\n".encode("utf-8"))
            except OSError:
                continue
            total_files += 1
            cache_key = (str(root), relative, label, stat.st_size, stat.st_mtime_ns)
            file_entries = _FILE_ENTRY_CACHE.get(cache_key)
            if file_entries is None:
                try:
                    if path.suffix.lower() == ".txt":
                        file_entries = [_txt_entry(root, path, label)]
                    else:
                        file_entries = _yaml_entries(root, path, label)
                except OSError:
                    continue
                _FILE_ENTRY_CACHE[cache_key] = file_entries
            for entry in file_entries:
                if entry["key"] and entry["key"] not in entries:
                    entries[entry["key"]] = entry
        folders.append({"label": label, "path": str(root), "count": len(entries) - before})

    ordered = sorted(entries.values(), key=lambda entry: entry["key"])
    return {
        "entries": entries,
        "items": ordered,
        "folders": folders,
        "folder": str(Path(roots[0][1]).resolve()) if len(roots) == 1 else "",
        "count": len(ordered),
        "file_count": total_files,
        "signature": signature.hexdigest(),
        "built_at": time.time(),
    }


def get_library(
    folder=None,
    refresh: bool = False,
    max_age: float | None = INDEX_TTL_SECONDS,
) -> dict:
    root = _resolve_folder(folder)
    key = str(root)
    with _LIBRARY_LOCK:
        data = _LIBRARY_CACHE.get(key)
        stale = data is None or (max_age is not None and time.time() - data["built_at"] > max_age)
        if refresh or stale:
            data = build_library([(root.name or str(root), root)])
            _LIBRARY_CACHE[key] = data
        return data


def _direct_wildcard_files(folder: Path) -> list[str]:
    names = []
    try:
        entries = list(os.scandir(folder))
    except OSError:
        return names
    for entry in entries:
        try:
            if entry.is_file() and os.path.splitext(entry.name)[1].lower() in WILDCARD_EXTENSIONS:
                names.append(entry.name)
        except OSError:
            continue
    return sorted(names, key=str.lower)


def folder_listing(path_text: str = "") -> dict:
    base = _base_dir()
    text = str(path_text or "").strip()
    if text:
        path = Path(text).expanduser()
        if not path.is_absolute():
            path = base / path
        try:
            path = path.resolve()
        except OSError as exc:
            raise ValueError(f"Invalid folder: {text}") from exc
    else:
        path = base.resolve()
    if not path.exists():
        raise FileNotFoundError(f"Folder does not exist: {path}")
    if not path.is_dir():
        raise NotADirectoryError(f"Not a folder: {path}")

    directories = []
    try:
        children = list(os.scandir(path))
    except OSError as exc:
        raise PermissionError(f"Cannot read folder: {path}") from exc
    for entry in children:
        name = entry.name
        if name.startswith(".") or name == "__pycache__":
            continue
        try:
            if not entry.is_dir():
                continue
        except OSError:
            continue
        directories.append({"name": name, "path": str(Path(entry.path).resolve())})
    directories.sort(key=lambda item: item["name"].lower())

    parent = str(path.parent) if path.parent != path else ""
    suggestions = []
    seen = set()
    for label, root in discover_roots():
        if str(root) in seen:
            continue
        seen.add(str(root))
        suggestions.append({"label": label, "path": str(root), "name": label})

    direct_files = _direct_wildcard_files(path)
    return {
        "path": str(path),
        "parent": parent,
        "name": path.name or str(path),
        "base_path": str(base),
        "direct_wildcard_count": len(direct_files),
        "direct_sample": direct_files[:5],
        "directories": directories,
        "suggestions": suggestions,
    }


def _public_item(entry: dict) -> dict:
    key = entry["key"]
    folder = key.rsplit("/", 1)[0] if "/" in key else ""
    return {
        "key": key,
        "name": key.rsplit("/", 1)[-1],
        "folder": folder,
        "source": entry["source"],
        "path": entry["path"],
        "kind": entry["kind"],
        "sample": entry["sample"],
        "count": entry.get("count"),
    }


def library_payload(library: dict | None = None, folder=None) -> dict:
    library = library if library is not None else get_library(folder)
    return {
        "count": library["count"],
        "file_count": library.get("file_count", library["count"]),
        "built_at": library["built_at"],
        "signature": library["signature"],
        "folder": library.get("folder", ""),
        "folders": library["folders"],
        "items": [_public_item(entry) for entry in library["items"]],
    }


def preview_wildcard(key: str, library: dict | None = None, folder=None) -> dict | None:
    library = library if library is not None else get_library(folder)
    normalized = _normalize_key(key)
    entry = library["entries"].get(normalized)
    if entry is None:
        return None
    truncated = False
    if entry["kind"] == "yaml":
        choices = list(entry.get("choices") or [])
    else:
        path = Path(entry["root"]) / entry["path"]
        if not path.is_file():
            return None
        try:
            size = path.stat().st_size
            text = _read_text(path, 2_000_000)
            truncated = size > 2_000_000
            choices = _txt_choices_from_text(text)
        except OSError:
            return None
    return {
        "key": normalized,
        "source": entry["source"],
        "path": entry["path"],
        "kind": entry["kind"],
        "count": len(choices),
        "sample_lines": choices[:8],
        "truncated": truncated,
        "wildcard": f"__{normalized}__",
    }


def _normalize_piece(piece, index: int):
    if not isinstance(piece, dict):
        return None
    piece_type = str(piece.get("type", "")).strip().lower()
    if piece_type == "text":
        text = piece.get("text", "")
        text = text if isinstance(text, str) else str(text)
        return {"type": "text", "text": text} if text != "" else None
    if piece_type == "wildcard":
        key = _normalize_key(piece.get("key") or piece.get("wildcard") or "")
        return {"type": "wildcard", "key": key} if key else None
    if piece_type == "group":
        options = []
        for option in piece.get("options") or []:
            if isinstance(option, str):
                raw = option.strip()
                if not raw:
                    continue
                if raw.startswith("__") and raw.endswith("__") and len(raw) > 4:
                    options.append({"type": "wildcard", "key": _normalize_key(raw[2:-2])})
                else:
                    options.append({"type": "text", "text": raw})
                continue
            if not isinstance(option, dict):
                continue
            option_type = str(option.get("type", "")).strip().lower()
            if option_type == "wildcard":
                key = _normalize_key(option.get("key") or option.get("wildcard") or "")
                if key:
                    options.append({"type": "wildcard", "key": key})
            elif option_type == "text":
                text = option.get("text", "")
                text = text if isinstance(text, str) else str(text)
                if text.strip():
                    options.append({"type": "text", "text": text})
        if not options:
            return None
        group_id = str(piece.get("id") or f"group-{index}").strip() or f"group-{index}"
        return {
            "type": "group",
            "id": group_id,
            "name": str(piece.get("name") or "").strip(),
            "options": options,
        }
    return None


def coerce_document(value) -> dict:
    if isinstance(value, str):
        raw = value.strip()
        if not raw:
            return {"version": 1, "sequence": []}
        try:
            value = json.loads(raw)
        except (json.JSONDecodeError, TypeError):
            return {"version": 1, "sequence": [{"type": "text", "text": value}]}
    if isinstance(value, list):
        value = {"version": 1, "sequence": value}
    if not isinstance(value, dict):
        return {"version": 1, "sequence": []}
    sequence = value.get("sequence")
    if not isinstance(sequence, list):
        return {"version": 1, "sequence": []}

    normalized = []
    for index, piece in enumerate(sequence):
        item = _normalize_piece(piece, index)
        if item is None:
            continue
        if item["type"] == "text" and normalized and normalized[-1]["type"] == "text":
            normalized[-1]["text"] += item["text"]
        else:
            normalized.append(item)
    return {"version": 1, "sequence": normalized}


def _option_label(option: dict) -> str:
    if option["type"] == "wildcard":
        return f"__{option['key']}__"
    return option.get("text", "")


class _Resolver:
    def __init__(self, library: dict, seed=0, max_depth: int = MAX_DEPTH):
        self.entries = library["entries"]
        self.seed = int(seed)
        self.max_depth = int(max_depth)
        self.warnings: list[str] = []
        self.selections: list[dict] = []
        self._warned: set[str] = set()
        self._choice_cache: dict[str, tuple[float, list[str]]] = {}

    def warn(self, message: str) -> None:
        if message not in self._warned:
            self._warned.add(message)
            self.warnings.append(message)

    def _entry_choices(self, key: str, entry: dict) -> list[str]:
        if entry["kind"] == "yaml":
            return list(entry.get("choices") or [])
        path = Path(entry["root"]) / entry["path"]
        try:
            mtime = path.stat().st_mtime
            cached = self._choice_cache.get(key)
            if cached and cached[0] == mtime:
                return list(cached[1])
            choices = _txt_choices(path)
            self._choice_cache[key] = (mtime, choices)
            return list(choices)
        except OSError:
            return []

    def _resolve_wildcard(self, key: str, context: str, stack: tuple[str, ...], depth: int) -> str:
        token = f"__{key}__"
        if not key:
            return token
        if key in stack:
            self.warn(f"Cycle detected while expanding __{key}__; left it as plain text.")
            return token
        if depth > self.max_depth:
            self.warn(f"Maximum wildcard depth ({self.max_depth}) reached at {token}.")
            return token
        entry = self.entries.get(key)
        if entry is None:
            self.warn(f"Wildcard not found: {token}")
            return token
        choices = self._entry_choices(key, entry)
        if not choices:
            self.warn(f"Wildcard has no usable lines: {token}")
            return ""
        choice_index = _pick(self.seed, f"{context}/wildcard/{key}", len(choices))
        chosen = choices[choice_index]
        self.selections.append(
            {
                "kind": "wildcard",
                "key": key,
                "index": choice_index,
                "chosen": _sample_text(chosen, 160),
            }
        )
        return self.resolve_string(
            chosen,
            f"{context}/w/{key}/{choice_index}",
            stack + (key,),
            depth + 1,
        )

    def resolve_string(self, text: str, context: str = "root", stack: tuple[str, ...] = (), depth: int = 0) -> str:
        if not text:
            return ""
        if depth > self.max_depth:
            self.warn(f"Maximum wildcard depth ({self.max_depth}) reached.")
            return text
        parts: list[str] = []
        position = 0
        slot = 0
        while True:
            match = TOKEN_PATTERN.search(text, position)
            if match is None:
                parts.append(text[position:])
                break
            parts.append(text[position : match.start()])
            if match.group(1) is not None:
                key = _normalize_key(match.group(1))
                parts.append(self._resolve_wildcard(key, f"{context}/{slot}", stack, depth))
            else:
                options = [item.strip() for item in match.group(2).split("|")]
                option_index = _pick(self.seed, f"{context}/{slot}/raw-group", len(options))
                chosen = options[option_index]
                self.selections.append(
                    {
                        "kind": "raw-group",
                        "group": match.group(0)[:80],
                        "index": option_index,
                        "chosen": _sample_text(chosen, 160),
                    }
                )
                parts.append(
                    self.resolve_string(
                        chosen,
                        f"{context}/{slot}/raw-option-{option_index}",
                        stack,
                        depth + 1,
                    )
                )
            position = match.end()
            slot += 1
        return "".join(parts)

    def resolve_piece(self, piece: dict, context: str, depth: int = 0) -> str:
        piece_type = piece["type"]
        if piece_type == "text":
            return self.resolve_string(piece.get("text", ""), f"{context}/text", (), depth)
        if piece_type == "wildcard":
            return self._resolve_wildcard(piece["key"], context, (), depth)
        if piece_type == "group":
            options = piece["options"]
            option_index = _pick(self.seed, context, len(options))
            option = options[option_index]
            self.selections.append(
                {
                    "kind": "group",
                    "group": piece.get("name") or piece["id"],
                    "group_id": piece["id"],
                    "index": option_index,
                    "chosen": _sample_text(_option_label(option), 160),
                    "option_type": option["type"],
                }
            )
            option_context = f"{context}/option-{option_index}"
            if option["type"] == "text":
                return self.resolve_string(option.get("text", ""), option_context, (), depth)
            return self._resolve_wildcard(option["key"], option_context, (), depth)
        return ""


def resolve_document(document, seed=0, library: dict | None = None, folder=None) -> dict:
    if library is None:
        library = get_library(folder) if str(folder or "").strip() else empty_library()
    doc = coerce_document(document)
    resolver = _Resolver(library, seed=seed)
    group_counts: dict[str, int] = {}
    wildcard_counts: dict[str, int] = {}
    parts = []
    for index, piece in enumerate(doc["sequence"]):
        piece_type = piece["type"]
        if piece_type == "group":
            group_id = piece["id"]
            occurrence = group_counts.get(group_id, 0)
            group_counts[group_id] = occurrence + 1
            context = f"group/{group_id}" if occurrence == 0 else f"group/{group_id}#{occurrence}"
        elif piece_type == "wildcard":
            key = piece["key"]
            occurrence = wildcard_counts.get(key, 0)
            wildcard_counts[key] = occurrence + 1
            context = f"wildcard/{key}" if occurrence == 0 else f"wildcard/{key}#{occurrence}"
        else:
            context = f"text-{index}"
        parts.append(resolver.resolve_piece(piece, context))
    return {
        "prompt": "".join(parts),
        "warnings": resolver.warnings,
        "selections": resolver.selections,
        "document": doc,
    }


class WildcardPromptStudio:
    @classmethod
    def INPUT_TYPES(cls):
        return {
            "required": {
                "seed": (
                    "INT",
                    {
                        "default": 0,
                        "min": 0,
                        "max": 0xFFFFFFFFFFFFFFFF,
                        "control_after_generate": True,
                        "tooltip": "Controls every random group and wildcard choice. The same seed always gives the same prompt.",
                    },
                ),
            },
            "optional": {
                "prompt_json": (
                    "STRING",
                    {
                        "default": DEFAULT_PROMPT_JSON,
                        "multiline": True,
                    },
                ),
                "wildcard_folder": (
                    "STRING",
                    {
                        "default": "",
                        "multiline": False,
                        "tooltip": "Wildcard folder selected in the node UI. Files are indexed recursively from this folder.",
                    },
                ),
            },
        }

    RETURN_TYPES = ("STRING",)
    RETURN_NAMES = ("prompt",)
    FUNCTION = "build"
    CATEGORY = "text/wildcards"
    DESCRIPTION = "Compose a prompt from typed text, searchable wildcards, and random groups that pick one option based on the seed."

    @classmethod
    def IS_CHANGED(cls, seed=0, prompt_json=DEFAULT_PROMPT_JSON, wildcard_folder="", **kwargs):
        folder = str(wildcard_folder or "").strip()
        signature = ""
        try:
            if folder:
                root = _resolve_folder(folder)
                with _LIBRARY_LOCK:
                    library = _LIBRARY_CACHE.get(str(root))
                if library is not None:
                    signature = library.get("signature", "")
        except Exception:
            signature = ""
        payload = f"{int(seed or 0)}|{prompt_json or ''}|{folder}|{signature}"
        return hashlib.sha256(payload.encode("utf-8")).hexdigest()

    def build(self, seed=0, prompt_json=DEFAULT_PROMPT_JSON, wildcard_folder="", **kwargs):
        folder = str(wildcard_folder or "").strip()
        library = get_library(folder) if folder else empty_library()
        result = resolve_document(prompt_json, seed=seed, library=library)
        return (result["prompt"],)


def _json_error(message: str, status: int = 400):
    return web.json_response({"error": message}, status=status)


if PromptServer is not None and web is not None:
    routes = PromptServer.instance.routes

    @routes.get("/wildcard_studio/library")
    async def wildcard_studio_library(request):
        try:
            folder = request.query.get("folder", "")
            refresh = _bool(request.query.get("refresh", "false"))
            library = get_library(folder, refresh=refresh)
            return web.json_response(library_payload(library, folder=folder))
        except (ValueError, FileNotFoundError, NotADirectoryError, PermissionError) as exc:
            return _json_error(str(exc), status=400)
        except Exception as exc:
            return _json_error(str(exc), status=500)

    @routes.get("/wildcard_studio/folders")
    async def wildcard_studio_folders(request):
        try:
            path = request.query.get("path", "")
            return web.json_response(folder_listing(path))
        except (ValueError, FileNotFoundError, NotADirectoryError, PermissionError) as exc:
            return _json_error(str(exc), status=400)
        except Exception as exc:
            return _json_error(str(exc), status=500)

    @routes.get("/wildcard_studio/preview")
    async def wildcard_studio_preview(request):
        try:
            folder = request.query.get("folder", "")
            key = request.query.get("key", "")
            preview = preview_wildcard(key, folder=folder)
            if preview is None:
                return _json_error("Wildcard not found in the selected folder. Press ↻ to rescan.", status=404)
            return web.json_response(preview)
        except (ValueError, FileNotFoundError, NotADirectoryError, PermissionError) as exc:
            return _json_error(str(exc), status=400)
        except Exception as exc:
            return _json_error(str(exc))

    @routes.post("/wildcard_studio/resolve")
    async def wildcard_studio_resolve(request):
        try:
            data = await request.json()
            document = data.get("prompt_json", data.get("document", DEFAULT_PROMPT_JSON))
            seed = data.get("seed", 0)
            folder = data.get("folder", data.get("wildcard_folder", ""))
            result = resolve_document(document, seed=seed, folder=folder)
            return web.json_response(
                {
                    "prompt": result["prompt"],
                    "warnings": result["warnings"],
                    "selections": result["selections"],
                }
            )
        except (ValueError, FileNotFoundError, NotADirectoryError, PermissionError) as exc:
            return _json_error(str(exc), status=400)
        except Exception as exc:
            return _json_error(str(exc))


NODE_CLASS_MAPPINGS = {
    "WildcardPromptStudio": WildcardPromptStudio,
}

NODE_DISPLAY_NAME_MAPPINGS = {
    "WildcardPromptStudio": "Wildcard Studio",
}

__all__ = [
    "NODE_CLASS_MAPPINGS",
    "NODE_DISPLAY_NAME_MAPPINGS",
    "WildcardPromptStudio",
    "build_library",
    "coerce_document",
    "discover_roots",
    "empty_library",
    "folder_listing",
    "get_library",
    "library_payload",
    "preview_wildcard",
    "resolve_document",
]
