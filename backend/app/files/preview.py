"""Serve a project's own web pages so that their scripts run, without trusting them.

``sandbox`` without ``allow-same-origin`` gives the page an origin of its own: it cannot read the
app's storage or sign-in, or call the API as the user, even when its address is opened directly.
"""

from __future__ import annotations

import mimetypes
import re
from pathlib import Path

from app.core.errors import NotFoundError
from app.security.paths import SandboxPath

PREVIEW_HEADERS = {
    "Content-Security-Policy": "sandbox allow-scripts allow-forms allow-modals allow-pointer-lock",
    # Module scripts and fetch() come from the page's own origin ("null").
    "Access-Control-Allow-Origin": "*",
    # The address is the pass to these files, so other sites must not see it.
    "Referrer-Policy": "no-referrer",
    "Cache-Control": "no-store",
}

# Windows can report .js as text/plain, which browsers then refuse to run.
_TYPES = {
    ".html": "text/html; charset=utf-8",
    ".htm": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".mjs": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json",
    ".svg": "image/svg+xml",
    ".wasm": "application/wasm",
    ".woff2": "font/woff2",
}

# Reading localStorage throws in a sandboxed page, which stops games that save a score.
_STORAGE = b"""<script>["localStorage","sessionStorage"].forEach(function(n){try{window[n]}catch(e){\
var m=new Map();Object.defineProperty(window,n,{configurable:true,value:{\
getItem:function(k){k=String(k);return m.has(k)?m.get(k):null},\
setItem:function(k,v){m.set(String(k),String(v))},removeItem:function(k){m.delete(String(k))},\
clear:function(){m.clear()},key:function(i){return Array.from(m.keys())[i]||null},\
get length(){return m.size}}})}});</script>"""
_HEAD = re.compile(rb"<head(?:\s[^>]*)?>", re.I)
_DOCTYPE = re.compile(rb"^\s*(?:\xef\xbb\xbf)?\s*<!doctype[^>]*>", re.I)


def content_type(file: Path) -> str:
    return _TYPES.get(file.suffix.lower()) or mimetypes.guess_type(file.name)[0] or "application/octet-stream"


def with_storage(page: bytes) -> bytes:
    """Add temporary storage before the page's own scripts. A doctype has to stay first."""
    found = _HEAD.search(page) or _DOCTYPE.match(page)
    at = found.end() if found else 0
    return page[:at] + _STORAGE + page[at:]


def preview_path(sandbox: SandboxPath, path: str) -> Path:
    """The file to serve. Hidden files (.env, .git) can hold secrets and are never served."""
    file = sandbox.resolve(path)
    if file.is_dir():
        file = sandbox.resolve(f"{path.rstrip('/')}/index.html".lstrip("/"))
    # Checked on the real name: Windows also answers to short ones such as GIT~1.
    if any(part.startswith(".") for part in sandbox.relative(file).split("/")) or not file.is_file():
        raise NotFoundError("Not found")
    return file
