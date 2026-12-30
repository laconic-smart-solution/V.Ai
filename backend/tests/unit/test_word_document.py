"""Claude can save a real Word document in the project, and nowhere else."""

from types import SimpleNamespace

import pytest
from docx import Document
from docx.oxml.ns import qn

from app.claude.documents import WORD_TOOL_NAME, document_server, save_word_document
from app.claude.permissions import ToolPolicy
from app.claude.translate import MessageTranslator
from app.core.errors import PathSecurityError
from app.runtime.policy import get_command_policy

NAME = "泰国BOI口播文案_5条.docx"
MARKDOWN = "# 泰国 BOI\n\n第一行\n第二行 **重点** `x` [站点](https://example.com)\n\n1. 一\n   - 子项\n2. 二\n\n文字\n\n1. 新\n\n> 引用\n\n| 甲 | 乙 |\n|---|---|\n| 1 | 2 |\n\n---\n\n```\na = 1\n  b\n```\n"


def test_markdown_becomes_a_word_document(tmp_path):
    assert save_word_document(tmp_path, NAME, MARKDOWN + "\x0b") == NAME
    doc = Document(str(tmp_path / NAME))
    text = {p.text: p for p in doc.paragraphs}
    assert text["泰国 BOI"].style.name == "Heading 1"
    assert "第一行\n第二行 重点 x 站点" in text
    assert text["一"].style.name == "List Number"
    assert text["子项"].style.name == "List Bullet 2"
    assert "a = 1\n  b" in text
    assert [[c.text for c in row.cells] for row in doc.tables[0].rows] == [["甲", "乙"], ["1", "2"]]
    series = [text[t]._p.pPr.numPr.numId.val for t in ("一", "二", "新")]
    assert series[0] == series[1] != series[2]
    for style in ("Normal", "Heading 1"):
        assert doc.styles[style].element.rPr.rFonts.get(qn("w:eastAsia")) == "Microsoft YaHei"


def test_the_file_stays_in_the_project(tmp_path):
    project = tmp_path / "demo"
    project.mkdir()
    assert save_word_document(project, str(project / "out" / "a.docx"), "x") == "out/a.docx"
    for path in ("../a.docx", str(tmp_path / "a.docx")):
        with pytest.raises(PathSecurityError):
            save_word_document(project, path, "x")
    for path, content in (("a.doc", "x"), ("a.docx", " ")):
        with pytest.raises(ValueError):
            save_word_document(project, path, content)
    assert not (tmp_path / "a.docx").exists()


def test_it_follows_the_rules_for_edits(tmp_path):
    policy = ToolPolicy(get_command_policy(), allow_web=False)

    def action(path, mode="default"):
        return policy.evaluate(WORD_TOOL_NAME, {"file_path": path, "content": "x"}, tmp_path, mode).action

    assert action("a.docx") == action(str(tmp_path / "a.docx")) == "allow"
    assert action("../a.docx") == "deny"
    assert action("a.docx", "plan") == "deny"


def test_the_chat_learns_about_the_new_file(tmp_path):
    translator = MessageTranslator(tmp_path)
    translator.tools["w"] = (WORD_TOOL_NAME, {"file_path": NAME, "content": "x"})
    result = type("ToolResultBlock", (), {"tool_use_id": "w", "content": "Saved", "is_error": None})()
    events = translator._on_UserMessage(SimpleNamespace(content=[result]))
    assert ("file_changed", {"path": NAME, "tool": WORD_TOOL_NAME, "change": "created"}) in [(str(t), d) for t, d in events]


def test_the_tool_is_offered(tmp_path):
    assert document_server(tmp_path)["vai_docs"]["alwaysLoad"] is True
