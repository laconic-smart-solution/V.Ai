"""Lets Claude save a real Word document in the project.

Claude writes Markdown and this turns it into a .docx file. Without it Claude can only
write text files, and a text file named .doc is not a Word document.
``desktop/src/local/documents.ts`` offers the same tool to chats that run on the
developer's computer; keep the two in step.
"""

from __future__ import annotations

import asyncio
import logging
import os
import re
from pathlib import Path
from typing import Any

from app.core.errors import PathSecurityError
from app.security.paths import SandboxPath

log = logging.getLogger(__name__)

SERVER_NAME = "vai_docs"
WORD_TOOL_NAME = f"mcp__{SERVER_NAME}__create_word_document"
MAX_CONTENT_CHARS = 1_000_000

DESCRIPTION = (
    "Create a real Word document (.docx) in the project folder from Markdown. Use it whenever the person asks for "
    "a Word, .doc or .docx file. Never write such a file with Write or a script: that does not make a Word "
    "document. Headings, lists, tables, quotes, links, code, bold, italic and strikethrough are kept, and every line "
    "break stays a line break. Pictures are not included. An existing file with that name is replaced, so to change a "
    "document, call it again with the whole new text. The person gets a button for the file in the chat."
)
SCHEMA: dict[str, Any] = {
    "type": "object",
    "properties": {
        "file_path": {"type": "string", "description": "Name of the new file in the project folder, ending in .docx."},
        "content": {"type": "string", "description": "The whole document as Markdown."},
    },
    "required": ["file_path", "content"],
}

LATIN_FONT, ASIAN_FONT, CODE_FONT = "Calibri", "Microsoft YaHei", "Consolas"
# Word cannot store these characters.
_CONTROL = re.compile("[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff\ud800-\udfff]")


def _set_font(rpr: Any, latin: str) -> None:
    from docx.oxml.ns import qn

    fonts = rpr.get_or_add_rFonts()
    for name in list(fonts.attrib):
        del fonts.attrib[name]
    for slot, font in (("ascii", latin), ("hAnsi", latin), ("cs", latin), ("eastAsia", ASIAN_FONT)):
        fonts.set(qn(f"w:{slot}"), font)


class _Writer:
    def __init__(self) -> None:
        from docx import Document
        from docx.shared import Mm, Pt, RGBColor

        self.doc = Document()
        section = self.doc.sections[0]
        section.page_width, section.page_height = Mm(210), Mm(297)
        section.left_margin = section.right_margin = Mm(25)
        section.top_margin = section.bottom_margin = Mm(25)
        for name in ("Normal", *(f"Heading {n}" for n in range(1, 7))):
            style = self.doc.styles[name]
            _set_font(style.element.get_or_add_rPr(), LATIN_FONT)
            if name != "Normal":
                style.font.color.rgb = RGBColor(0x1F, 0x1F, 0x1F)
                style.font.italic = False
        self.doc.styles["Normal"].font.size = Pt(11)

    def _run(self, paragraph: Any, text: str, marks: set[str], href: str | None) -> None:
        from docx.enum.dml import MSO_THEME_COLOR
        from docx.opc.constants import RELATIONSHIP_TYPE
        from docx.oxml import OxmlElement
        from docx.oxml.ns import qn

        run = paragraph.add_run(text)
        run.bold = True if "strong" in marks else None
        run.italic = True if "em" in marks else None
        run.font.strike = True if "s" in marks else None
        if "code" in marks:
            _set_font(run._r.get_or_add_rPr(), CODE_FONT)
        if href:
            run.font.underline = True
            run.font.color.theme_color = MSO_THEME_COLOR.HYPERLINK
            link = OxmlElement("w:hyperlink")
            link.set(qn("r:id"), paragraph.part.relate_to(href, RELATIONSHIP_TYPE.HYPERLINK, is_external=True))
            run._r.addprevious(link)
            link.append(run._r)

    def _inline(self, paragraph: Any, token: Any, *, bold: bool = False) -> None:
        marks: set[str] = {"strong"} if bold else set()
        href: str | None = None
        for child in token.children or []:
            if child.type in ("softbreak", "hardbreak"):
                paragraph.add_run().add_break()
            elif child.type == "link_open":
                target = str(child.attrGet("href") or "")
                href = target if re.match(r"(https?://|mailto:)", target, re.I) else None
            elif child.type == "link_close":
                href = None
            elif child.type.endswith("_open"):
                marks.add(child.tag)
            elif child.type.endswith("_close"):
                if not (bold and child.tag == "strong"):
                    marks.discard(child.tag)
            elif child.type == "code_inline":
                self._run(paragraph, child.content, marks | {"code"}, href)
            elif child.content:
                self._run(paragraph, child.content, marks, href)

    def _new_numbering(self, style: str, start: int) -> int:
        """Word goes on counting through the whole document unless each list has its own number series."""
        numbering = self.doc.part.numbering_part.element
        base = self.doc.styles[style].element.pPr.numPr.numId.val
        num = numbering.add_num(numbering.num_having_numId(base).abstractNumId.val)
        num.add_lvlOverride(ilvl=0).add_startOverride(start)
        return num.numId

    def _table(self, tokens: list[Any]) -> None:
        rows: list[list[Any]] = []
        for token in tokens:
            if token.type == "tr_open":
                rows.append([])
            elif token.type == "inline":
                rows[-1].append(token)
        table = self.doc.add_table(rows=len(rows), cols=max(map(len, rows)), style="Table Grid")
        for r, row in enumerate(rows):
            for c, cell in enumerate(row):
                self._inline(table.cell(r, c).paragraphs[0], cell, bold=r == 0)
        self.doc.add_paragraph()

    def write(self, markdown: str) -> Any:
        from docx.oxml import OxmlElement
        from docx.oxml.ns import qn
        from docx.shared import Mm, Pt
        from markdown_it import MarkdownIt

        tokens = MarkdownIt("commonmark", {"html": False}).enable(["table", "strikethrough"]).parse(markdown)
        lists: list[tuple[str, int | None]] = []  # style, number series
        quotes = 0
        first_in_item = False
        i = 0
        while i < len(tokens):
            token = tokens[i]
            if token.type in ("bullet_list_open", "ordered_list_open"):
                ordered = token.type == "ordered_list_open"
                depth = min(len(lists) + 1, 3)
                style = ("List Number" if ordered else "List Bullet") + (f" {depth}" if depth > 1 else "")
                start = token.attrGet("start")
                lists.append((style, self._new_numbering(style, int(1 if start is None else start)) if ordered else None))
            elif token.type in ("bullet_list_close", "ordered_list_close"):
                lists.pop()
            elif token.type == "list_item_open":
                first_in_item = True
            elif token.type == "blockquote_open":
                quotes += 1
            elif token.type == "blockquote_close":
                quotes -= 1
            elif token.type == "heading_open":
                self._inline(self.doc.add_heading(level=int(token.tag[1])), tokens[i + 1])
                i += 1
            elif token.type == "paragraph_open":
                paragraph = self.doc.add_paragraph()
                if lists and first_in_item:
                    style, series = lists[-1]
                    paragraph.style = style
                    if series is not None:
                        num = paragraph._p.get_or_add_pPr().get_or_add_numPr()
                        num.get_or_add_ilvl().val = 0
                        num.get_or_add_numId().val = series
                elif lists or quotes:
                    paragraph.paragraph_format.left_indent = Mm(6.35 * (len(lists) + quotes))
                first_in_item = False
                self._inline(paragraph, tokens[i + 1])
                i += 1
            elif token.type in ("fence", "code_block"):
                paragraph = self.doc.add_paragraph()
                paragraph.paragraph_format.left_indent = Mm(6.35 * (len(lists) + quotes))
                run = paragraph.add_run(token.content.rstrip("\n"))
                run.font.size = Pt(9.5)
                _set_font(run._r.get_or_add_rPr(), CODE_FONT)
            elif token.type == "hr":
                border = OxmlElement("w:pBdr")
                line = OxmlElement("w:bottom")
                for key, value in (("val", "single"), ("sz", "6"), ("space", "1"), ("color", "BFBFBF")):
                    line.set(qn(f"w:{key}"), value)
                border.append(line)
                self.doc.add_paragraph()._p.get_or_add_pPr().insert_element_before(
                    border, "w:shd", "w:tabs", "w:spacing", "w:ind", "w:jc", "w:rPr")
            elif token.type == "table_open":
                end = next(n for n in range(i, len(tokens)) if tokens[n].type == "table_close")
                self._table(tokens[i:end])
                i = end
            i += 1
        return self.doc


def word_file_path(project_dir: Path, file_path: str) -> tuple[Path, str]:
    """The checked place of the new file, and its name from the project folder."""
    sandbox = SandboxPath(project_dir)
    if os.path.isabs(file_path):
        try:
            file_path = Path(os.path.realpath(file_path)).relative_to(sandbox.root).as_posix()
        except ValueError:
            raise PathSecurityError("Path escapes the workspace") from None
    if not file_path.lower().endswith(".docx"):
        raise ValueError("file_path must end in .docx")
    target = sandbox.resolve(file_path)
    return target, sandbox.relative(target)


def save_word_document(project_dir: Path, file_path: str, content: str) -> str:
    target, name = word_file_path(project_dir, file_path)
    text = _CONTROL.sub("", content)
    if not text.strip():
        raise ValueError("content is empty")
    if len(text) > MAX_CONTENT_CHARS:
        raise ValueError("The document is too long")
    document = _Writer().write(text)
    target.parent.mkdir(parents=True, exist_ok=True)
    document.save(str(target))
    return name


def document_server(project_dir: Path) -> dict[str, Any]:
    async def create_word_document(args: dict[str, Any]) -> dict[str, Any]:
        try:
            name = await asyncio.to_thread(save_word_document, project_dir, str(args.get("file_path") or ""),
                                           str(args.get("content") or ""))
        except (PathSecurityError, ValueError) as exc:
            return {"content": [{"type": "text", "text": str(exc)}], "is_error": True}
        except Exception:
            log.exception("could not create a Word document")
            return {"content": [{"type": "text", "text": "The Word document could not be saved."}], "is_error": True}
        return {"content": [{"type": "text", "text": f"Saved the Word document {name}."}]}

    try:
        import docx  # noqa: F401 - do not offer a tool that cannot work
        import markdown_it  # noqa: F401
        from claude_agent_sdk import create_sdk_mcp_server, tool

        server = create_sdk_mcp_server(SERVER_NAME, tools=[
            tool("create_word_document", DESCRIPTION, SCHEMA)(create_word_document)])
    except Exception:  # a missing package must not stop the chat itself
        log.exception("Word document tool unavailable")
        return {}
    return {SERVER_NAME: {**server, "alwaysLoad": True}}
