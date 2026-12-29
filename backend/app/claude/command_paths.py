"""Finds shell commands that would look outside the project folder on the server.

This reads the words of a command, so it stops the direct ways (``ls /``, ``dir D:``,
``cat ~/x``, ``type ..\\..\\x``). It cannot see what a program does once it runs: a
script can still open any file the service account can. Only an isolated runtime
closes that.
"""

from __future__ import annotations

import os
import re
from pathlib import Path

from app.security.paths import is_within

OUTSIDE = "Command references a path outside the project. Use paths relative to the project folder"
ABOUT_SERVER = "Information about the server is not available"

_WORD = re.compile(r"""(?:[^\s"';|&<>()`]|"[^"]*"|'[^']*')+|[;|&()\n`]""")
_SEPARATORS = set(";|&()\n`")
_HEREDOC = re.compile(r"<<-?[ \t]*(['\"]?)(\w+)\1([^\n]*)\n(.*?)\n[ \t]*\2(?=\s|$)", re.S)
_VARIABLE = re.compile(r"\$\{(?:env:)?(\w+)\}|\$(?:env:)?(\w+)", re.I)
_DEFAULT_VALUE = re.compile(r"\$\{\w+:?[-=+?][^}]*[/\\~]")
_FOLDER_NAMES = ("HOME|HOMEPATH|HOMEDRIVE|OLDPWD|USERPROFILE|APPDATA|LOCALAPPDATA|TEMP|TMP|TMPDIR|SYSTEMROOT|SYSTEMDRIVE"
                 "|WINDIR|COMSPEC|PROGRAMFILES|PROGRAMDATA|COMMONPROGRAMFILES|PUBLIC|PATH|CLAUDE_CONFIG_DIR"
                 "|COMPUTERNAME|HOSTNAME|USERNAME|USERDOMAIN")
_SERVER_FOLDER = re.compile(rf"\$(?:env:)?(?:{_FOLDER_NAMES})\b|\$\{{[#!]?(?:env:)?(?:{_FOLDER_NAMES})\b|%(?:{_FOLDER_NAMES})\b", re.I)
_DEVICE = re.compile(r"/dev/(null|stdin|stdout|stderr|tty|fd/\d)$")
_SWITCH = re.compile(r"/[a-z?]{1,3}(:.*)?$", re.I)

_SHELLS = {"bash", "sh", "zsh", "cmd", "powershell", "pwsh", "eval"}
_PATTERN_FIRST = {"grep", "egrep", "fgrep", "rg", "sed", "awk", "gawk"}
_SEPARATOR_OPTIONS = {"awk", "gawk", "cut", "sort", "paste", "column"}
_SWITCH_PROGRAMS = {"cmd", "findstr", "tasklist", "taskkill", "where", "robocopy", "xcopy"}
_SERVER_INFO = {"whoami", "hostname", "systeminfo", "ipconfig", "ifconfig", "df", "mount", "fsutil", "subst",
                "get-psdrive", "gdr", "get-volume", "get-computerinfo"}


def outside_project(value: str, project_dir: Path) -> bool:
    """Whether one path, written for Windows, Git Bash or PowerShell, leaves the project."""
    path = value.replace("\\", "/")
    if path.startswith("~") or path.lower().startswith("file:"):
        return True
    if _DEVICE.match(path):
        return False
    if drive := re.match(r"/([A-Za-z])(/.*)?$", path):  # Git Bash style: /c/...
        path = f"{drive[1]}:{drive[2] or '/'}"
    elif re.match(r"[A-Za-z]:$", path):
        path += "/"
    if path.startswith("//"):
        return True
    root = os.path.realpath(project_dir)
    return not is_within(Path(os.path.realpath(os.path.join(root, path))), Path(root))


def _is_path(word: str) -> bool:
    if re.match(r"(?!file:)[a-z][a-z0-9+.\-]+://", word, re.I):
        return False
    return bool(re.match(r"[/\\~]|[A-Za-z]:|file:", word, re.I) or ".." in re.split(r"[/\\]", word))


def _drop_heredoc_text(command: str) -> str:
    """Text written into a file is not a path. It is kept when a shell would run it."""
    if any(_program(w) in _SHELLS for w in _WORD.findall(command)):
        return command

    def body(m: re.Match) -> str:
        return m[0] if not m[1] and re.search(r"\$\(|`", m[4]) else f" {m[3]}\n"

    return _HEREDOC.sub(body, command)


def _program(word: str) -> str:
    return re.split(r"[/\\]", word.strip("\"'"))[-1].lower().removesuffix(".exe")


def command_problem(command: str, project_dir: Path, _depth: int = 0) -> str | None:
    """Why this command may not run, or None when no word of it leaves the project."""
    if _depth > 4:
        return OUTSIDE
    command = _drop_heredoc_text(command)
    if _SERVER_FOLDER.search(command) or _DEFAULT_VALUE.search(command) or "$'" in command:
        return OUTSIDE
    assigned = {m[1].lower() for m in re.finditer(r"(?:^|[\s;&|(])\$?(\w+)\s*=\s*(?!\"\"|''|[\s;&|)]|$)", command)}
    assigned |= {m[1].lower() for m in re.finditer(r"\b(?:for|foreach|read)\s+\(?\s*\$?(\w+)", command)}

    segment: list[str] = []
    for word in [*_WORD.findall(command), ";"]:
        if word not in _SEPARATORS:
            segment.append(word)
            continue
        if segment and (problem := _segment_problem(segment, project_dir, assigned, _depth)):
            return problem
        segment = []
    return None


def _segment_problem(words: list[str], project_dir: Path, assigned: set[str], depth: int) -> str | None:
    while len(words) > 1 and (re.match(r"\w+=", words[0]) or words[0] in {"do", "then", "else", "time", "command", "!", "{"}):
        if _word_problem(words[0], project_dir, assigned):
            return OUTSIDE
        words = words[1:]
    program = _program(words[0])
    if program in _SERVER_INFO:
        return ABOUT_SERVER
    if program in {"cd", "chdir", "set-location", "sl", "pushd"} and (len(words) == 1 or words[1].strip("\"'") in {"-", ""}):
        return OUTSIDE  # these go to the home folder, or to the folder before

    # The text to search for is not a path, unless it was already given with an option.
    pattern_due = program in _PATTERN_FIRST and "--files" not in words and not any(
        re.match(r"--(regexp|file|expression)\b|-[A-Za-z]*[ef]", w) for w in words[1:])
    previous = ""
    for raw in words:
        text = raw.replace('"', "").replace("'", "")
        before, previous = previous, text
        quoted = raw != text
        if quoted and (program in _SHELLS or re.search(r"\$\(|`", text)):
            if problem := command_problem(text, project_dir, depth + 1):
                return problem
        if raw is not words[0]:
            if program == "tr" or before in {"-m", "-am", "--message"} and program == "git":
                continue
            if program in _PATTERN_FIRST and (re.fullmatch(r"-[A-Za-z]*e|--regexp|--expression", before)):
                continue
            if program in _SEPARATOR_OPTIONS and (before in {"-d", "-F", "-t"} or re.match(r"-[dFt].", text)):
                continue
            if program in _SWITCH_PROGRAMS and _SWITCH.match(text):
                continue
            if pattern_due and not text.startswith("-"):
                pattern_due = False
                continue
        if _word_problem(raw, project_dir, assigned):
            return OUTSIDE
    return None


def _word_problem(raw: str, project_dir: Path, assigned: set[str]) -> bool:
    text = raw.replace('"', "").replace("'", "")

    def value(m: re.Match) -> str:
        name = (m[1] or m[2]).lower()
        if name == "pwd":
            return str(project_dir)
        return "_" if name in assigned else ""  # an unset variable leaves "/etc" of "$x/etc"

    text = _VARIABLE.sub(value, text)
    parts = {text, text.partition("=")[2]}
    if attached := re.match(r"-[A-Za-z]([/\\~].*|[A-Za-z]:.*)", text):
        parts.add(attached[1])
    if raw[0] not in "\"'":
        for part in tuple(parts):
            parts.update(re.split(r"[{},]", part))
    return any(p and _is_path(p) and outside_project(p, project_dir) for p in parts)
