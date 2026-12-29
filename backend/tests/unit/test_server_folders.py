"""Cloud chats must not read, or show, the server's own folders."""

import json
from pathlib import Path

import pytest
from claude_agent_sdk import (
    AssistantMessage,
    ResultMessage,
    StreamEvent,
    TextBlock,
    ToolResultBlock,
    ToolUseBlock,
    UserMessage,
)

from app.claude.permissions import ToolPolicy
from app.claude.translate import MessageTranslator
from app.runtime.policy import get_command_policy

tools = ToolPolicy(get_command_policy(), allow_web=True)


@pytest.fixture
def project(tmp_path) -> Path:
    p = tmp_path / "files" / "ann-ws" / "projects" / "demo"
    (p / "src").mkdir(parents=True)
    return p


@pytest.mark.parametrize("command", [
    "ls /", "ls /c", "ls /c/", "ls /etc", "cat /etc/passwd", "cat /proc/self/environ", "tree /", "find / -name x",
    "ls ~", "cat ~/x", "ls $HOME", "echo ${HOME}", "echo %USERPROFILE%", "echo $env:USERPROFILE", "echo $OLDPWD",
    "dir C:\\", "dir \\", "type \\Windows\\win.ini", "ls D:", "cd D: && dir", 'ls "C:/"', "ls //server/share",
    "dir \\\\server\\share", "cat file:///c:/x", "ls ..", "cd .. && ls", "ls ..\\..", 'ls -la "$PWD/../.."',
    "git -C .. status", "git -C/etc status", "cat src/../../x", "grep -r x --include=*.py /", "grep -efoo /etc/passwd",
    "grep -f /etc/passwd src/a", "rg --files /etc", "grep --file=/etc/passwd x", "echo /*", "ls {/etc,src}",
    "Get-ChildItem src,\\", 'ls ""/etc', "ls \\/etc", "ls $nothing/etc", "x=/etc; ls $x", 'x=""; ls $x/etc',
    "ls ${x:-/etc}", "ls $'\\x2fetc'", "cat < /etc/passwd", "echo $(ls /)", 'echo "$(ls /)"', "echo `ls /`",
    'bash -c "ls /"', "bash <<'EOF'\nls /\nEOF", "cat <<EOF\n$(ls /)\nEOF", 'powershell -c "dir \\"', "cmd /c dir \\",
    "cd", "cd && ls", "cd -", "cd ~", "whoami", "hostname", "git status && whoami", "df -h", "Get-PSDrive", "ls\n/etc; ls /",
])
@pytest.mark.parametrize("tool", ["Bash", "PowerShell", "Monitor"])
def test_commands_that_leave_the_project_are_denied(project, tool, command):
    assert tools.evaluate(tool, {"command": command}, project, "default").action == "deny"


@pytest.mark.parametrize("command", [
    "pwd", "ls", "ls -la src", "cd src && ls 2>/dev/null", "cat ./src/a.py", 'cd "my app" && git status',
    "git diff HEAD~1", "git log main..HEAD", "git diff main...HEAD", "git show HEAD:src/a.py", "go test ./...",
    'grep -rn "/api/v1" src', "grep -rne /api src", "rg '^/admin' src", "echo $PWD", 'ls "$PWD/src"',
    'echo "a / b"', "npm test 2>&1 | tail -5", "python -m pytest tests/unit", "find . -name '*.py'", "ls {src,docs}",
])
def test_ordinary_reading_is_not_asked_about(project, command):
    assert tools.evaluate("Bash", {"command": command}, project, "default").action == "allow"


@pytest.mark.parametrize("command", [
    "curl https://example.com/a/b", "sed -n '/start/,/end/p' src/a.py", "awk -F/ '{print $1}' a.txt", "cut -d / -f 1 a.txt",
    "awk '/total/ {print $1}' a.txt", "ls src/..", 'git commit -m "/api is faster"', "for f in src/*; do cat $f; done",
    "for d in src; do ls $d/a; done", "findstr /i /s x *.py", "tr / _ < a.txt",
    "cat > a.html <<'EOF'\n<a href=\"/home\">x</a> / ../b\nEOF", 'python -c "print(1 / 2)"', "echo hi > out.txt",
])
def test_ordinary_work_is_still_possible(project, command):
    assert tools.evaluate("Bash", {"command": command}, project, "default").action == "ask"


def test_full_paths_inside_the_project_still_work(project):
    posix = project.as_posix()
    git_bash = f"/{posix[0].lower()}{posix[2:]}" if posix[1] == ":" else posix
    for path in (str(project), posix, git_bash):
        assert tools.evaluate("Bash", {"command": f'ls "{path}/src"'}, project, "default").action == "allow"


@pytest.mark.parametrize("tool,tool_input,action", [
    ("Glob", {"pattern": "**/*.py"}, "allow"), ("Glob", {"pattern": "src/../../*"}, "deny"),
    ("Glob", {"pattern": "{..,src}/*"}, "deny"), ("Glob", {"pattern": "/etc/*"}, "deny"), ("Glob", {"pattern": "/*"}, "deny"),
    ("Glob", {"pattern": "~/*"}, "deny"), ("Grep", {"pattern": "x", "glob": "../**"}, "deny"),
    ("Grep", {"pattern": "/api/v1"}, "allow"), ("Grep", {"pattern": "../x"}, "allow"),
    ("Grep", {"pattern": "x", "glob": "*.{ts,tsx}"}, "allow"), ("Read", {"file_path": "~/x"}, "deny"),
    ("Read", {"file_path": "/etc/passwd"}, "deny"), ("Read", {"file_path": "src/a.py"}, "allow"),
])
def test_file_tools(project, tool, tool_input, action):
    assert tools.evaluate(tool, tool_input, project, "default").action == action


def spellings(path: Path) -> list[str]:
    posix = path.as_posix()
    out = [str(path), posix, json.dumps(str(path))[1:-1], str(path).upper()]
    return [*out, f"/{posix[0].lower()}{posix[2:]}"] if posix[1] == ":" else out


def test_answers_and_tools_name_the_project_not_the_server(project):
    t = MessageTranslator(project)
    root = project.parent.parent
    for folder in [*spellings(project), *spellings(root), *spellings(root.parent)]:
        events = t.translate(AssistantMessage([TextBlock(f"You are in `{folder}`."),
                                               ToolUseBlock("t", "Bash", {"command": f"ls {folder}"})], "m"))
        events += t.translate(UserMessage([ToolResultBlock("t", f"{folder}\n", is_error=False)]))
        events += t.translate(ResultMessage("success", 1, 1, False, 1, "s", total_cost_usd=0, result=folder))
        shown = json.dumps([e[1] for e in events]).lower()
        assert "ann-ws" not in shown and "files" not in shown and project.anchor.lower().strip("\\/") + "\\" not in shown
    answer = t.translate(AssistantMessage([TextBlock(f"You are in {project}")], "m"))[0][1]["content"]
    assert answer == "You are in demo"


def test_the_git_bash_name_of_the_temp_folder_is_hidden(project, monkeypatch):
    monkeypatch.setattr("tempfile.tempdir", str(project.parent.parent.parent.parent))
    t = MessageTranslator(project)
    assert t.mask.text("/tmp/files/ann-ws/projects/demo/src") == "demo/src"


def test_files_are_named_from_the_project_folder(project):
    t = MessageTranslator(project)
    call = t.translate(AssistantMessage([ToolUseBlock("w", "Write", {"file_path": str(project / "src" / "a.py"),
                                                                    "content": "x"})], "m"))[0][1]
    assert call["input"]["file_path"] == "src/a.py"
    changed = t.translate(UserMessage([ToolResultBlock("w", "ok", is_error=False)]))[-1]
    assert changed == ("file_changed", {"path": "src/a.py", "tool": "Write", "change": "created"})


@pytest.mark.parametrize("kind,field", [("text_delta", "text"), ("thinking_delta", "thinking")])
def test_live_text_never_shows_a_folder_split_between_pieces(project, kind, field):
    text = f"Dir: {project}\\src and {project.parent.parent.parent.as_posix()} D"

    def stream(pieces):
        t = MessageTranslator(project)
        events = [{"type": "content_block_delta", "index": 0, "delta": {"type": kind, field: p}} for p in pieces]
        out = [t.translate(StreamEvent("u", "s", e)) for e in [*events, {"type": "content_block_stop", "index": 0}]]
        return "".join(data["text"] for sent in out for _, data in sent)

    wanted = "Dir: demo\\src and workspaces D"
    assert stream(text) == wanted  # one character at a time
    for cut in range(len(text)):
        assert stream([text[:cut], text[cut:]]) == wanted


def test_a_late_stop_does_not_repeat_text_after_the_message(project):
    t = MessageTranslator(project)
    t.translate(StreamEvent("u", "s", {"type": "content_block_delta", "index": 0,
                                       "delta": {"type": "text_delta", "text": str(project)[:4]}}))
    t.translate(AssistantMessage([TextBlock("done")], "m"))
    assert t.translate(StreamEvent("u", "s", {"type": "content_block_stop", "index": 0})) == []
