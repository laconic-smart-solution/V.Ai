// Lets Claude save a real Word document: Claude writes Markdown and this turns it into a .docx file.
// backend/app/claude/documents.py offers the same tool to server chats; keep the two in step.
import fs from 'node:fs';
import path from 'node:path';
import type { IParagraphOptions, ParagraphChild } from 'docx';
import type { Token } from 'markdown-it';

const SERVER_NAME = 'vai_docs';
export const WORD_TOOL = `mcp__${SERVER_NAME}__create_word_document`;
const MAX_CONTENT_CHARS = 1_000_000;

const DESCRIPTION =
  'Create a real Word document (.docx) in the project folder from Markdown. Use it whenever the person asks for ' +
  'a Word, .doc or .docx file. Never write such a file with Write or a script: that does not make a Word ' +
  'document. Headings, lists, tables, quotes, links, code, bold, italic and strikethrough are kept, and every line ' +
  'break stays a line break. Pictures are not included. An existing file with that name is replaced, so to change a ' +
  'document, call it again with the whole new text. The person gets a button for the file in the chat.';

const font = (latin: string) => ({ ascii: latin, hAnsi: latin, cs: latin, eastAsia: 'Microsoft YaHei' });
const TEXT_FONT = font('Calibri');
const CODE_FONT = font('Consolas');
const INDENT = 360;
// Word cannot store these characters.
// eslint-disable-next-line no-control-regex
const CONTROL = /[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g;

export async function wordDocument(markdown: string): Promise<Buffer> {
  // Loaded only when needed: starting a chat does not wait for them.
  const docx = await import('docx');
  const { default: MarkdownIt } = await import('markdown-it');
  const { Document, ExternalHyperlink, HeadingLevel, Packer, Paragraph, Table, TableCell, TableRow, TextRun, WidthType } = docx;
  const headings = [
    HeadingLevel.HEADING_1, HeadingLevel.HEADING_2, HeadingLevel.HEADING_3,
    HeadingLevel.HEADING_4, HeadingLevel.HEADING_5, HeadingLevel.HEADING_6,
  ];
  const tokens = new MarkdownIt('commonmark', { html: false }).enable(['table', 'strikethrough']).parse(markdown, {});

  const inline = (token: Token, bold = false): ParagraphChild[] => {
    const out: ParagraphChild[] = [];
    const marks = new Set<string>(bold ? ['strong'] : []);
    let href: string | null = null;
    const add = (text: string, code = false) => {
      const run = new TextRun({
        text,
        bold: marks.has('strong') || undefined,
        italics: marks.has('em') || undefined,
        strike: marks.has('s') || undefined,
        ...(code ? { font: CODE_FONT } : {}),
        ...(href ? { color: '0563C1', underline: {} } : {}),
      });
      out.push(href ? new ExternalHyperlink({ link: href, children: [run] }) : run);
    };
    for (const child of token.children ?? []) {
      if (child.type === 'softbreak' || child.type === 'hardbreak') out.push(new TextRun({ break: 1 }));
      else if (child.type === 'link_open') {
        const target = String(child.attrGet('href') ?? '');
        href = /^(https?:\/\/|mailto:)/i.test(target) ? target : null;
      } else if (child.type === 'link_close') href = null;
      else if (child.type.endsWith('_open')) marks.add(child.tag);
      else if (child.type.endsWith('_close')) {
        if (!(bold && child.tag === 'strong')) marks.delete(child.tag);
      } else if (child.content) add(child.content, child.type === 'code_inline');
    }
    return out;
  };

  const children: Array<InstanceType<typeof Paragraph> | InstanceType<typeof Table>> = [];
  const paragraph = (options: IParagraphOptions) => children.push(new Paragraph(options));
  // Each numbered list has its own series, or Word would go on counting from the last one.
  const series: number[] = [];
  const lists: Array<string | null> = [];
  let quotes = 0;
  let firstInItem = false;
  const indent = () => ({ left: INDENT * (lists.length + quotes) });

  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i]!;
    switch (token.type) {
      case 'bullet_list_open':
        lists.push(null);
        break;
      case 'ordered_list_open':
        lists.push(`list-${series.length}`);
        series.push(Number(token.attrGet('start') ?? 1));
        break;
      case 'bullet_list_close':
      case 'ordered_list_close':
        lists.pop();
        break;
      case 'list_item_open':
        firstInItem = true;
        break;
      case 'blockquote_open':
        quotes += 1;
        break;
      case 'blockquote_close':
        quotes -= 1;
        break;
      case 'heading_open':
        paragraph({ heading: headings[Number(token.tag[1]) - 1], children: inline(tokens[(i += 1)]!) });
        break;
      case 'paragraph_open': {
        const level = Math.min(lists.length, 3) - 1;
        const reference = lists.at(-1);
        const text = inline(tokens[(i += 1)]!);
        if (lists.length && firstInItem) {
          paragraph({ children: text, ...(reference ? { numbering: { reference, level } } : { bullet: { level } }) });
        } else paragraph({ children: text, ...(lists.length || quotes ? { indent: indent() } : {}) });
        firstInItem = false;
        break;
      }
      case 'fence':
      case 'code_block':
        paragraph({
          indent: indent(),
          children: token.content.replace(/\n+$/, '').split('\n').map(
            (line, n) => new TextRun({ text: line, font: CODE_FONT, size: 19, ...(n ? { break: 1 } : {}) }),
          ),
        });
        break;
      case 'hr':
        paragraph({ thematicBreak: true });
        break;
      case 'table_open': {
        const rows: Token[][] = [];
        for (i += 1; tokens[i]!.type !== 'table_close'; i += 1) {
          if (tokens[i]!.type === 'tr_open') rows.push([]);
          else if (tokens[i]!.type === 'inline') rows.at(-1)!.push(tokens[i]!);
        }
        const cols = Math.max(...rows.map((row) => row.length));
        children.push(
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            columnWidths: Array<number>(cols).fill(Math.floor(9000 / cols)),
            rows: rows.map(
              (row, r) =>
                new TableRow({
                  children: row.map((cell) => new TableCell({ children: [new Paragraph({ children: inline(cell, r === 0), spacing: { after: 0 } })] })),
                }),
            ),
          }),
        );
        paragraph({});
        break;
      }
    }
  }

  const heading = (size: number) => ({ run: { font: TEXT_FONT, size, bold: true, color: '1F1F1F' }, paragraph: { spacing: { before: 240, after: 120 } } });
  const document = new Document({
    styles: {
      default: {
        document: { run: { font: TEXT_FONT, size: 22 }, paragraph: { spacing: { after: 160, line: 276 } } },
        heading1: heading(32), heading2: heading(28), heading3: heading(24),
        heading4: heading(22), heading5: heading(22), heading6: heading(22),
      },
    },
    numbering: {
      config: series.map((start, n) => ({
        reference: `list-${n}`,
        levels: [0, 1, 2].map((level) => ({
          level, start, format: 'decimal' as const, text: `%${level + 1}.`,
          style: { paragraph: { indent: { left: INDENT * (level + 1), hanging: INDENT } } },
        })),
      })),
    },
    sections: [{ properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1417, bottom: 1417, left: 1417, right: 1417 } } }, children }],
  });
  return Packer.toBuffer(document);
}

/** The person's approval and the folder rules were checked before this runs (policy.ts). */
export async function saveWordDocument(projectFolder: string, filePath: string, content: string): Promise<string> {
  if (!filePath.toLowerCase().endsWith('.docx')) throw new Error('file_path must end in .docx');
  const text = content.replace(CONTROL, '');
  if (!text.trim()) throw new Error('content is empty');
  if (text.length > MAX_CONTENT_CHARS) throw new Error('The document is too long');
  const target = path.resolve(projectFolder, filePath);
  const data = await wordDocument(text);
  await fs.promises.mkdir(path.dirname(target), { recursive: true });
  try {
    await fs.promises.writeFile(target, data);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === 'EBUSY' || code === 'EPERM') throw new Error('The file is open in another program. Ask the person to close it, then try again.');
    throw err;
  }
  return filePath;
}

/** Empty when the SDK or zod cannot provide it: the chat works without the tool. */
export function documentServer(
  sdk: Record<string, unknown>,
  zod: Record<string, unknown>,
  projectFolder: string,
): Record<string, unknown> {
  try {
    const { z } = zod as unknown as typeof import('zod');
    const { createSdkMcpServer, tool } = sdk as unknown as typeof import('@anthropic-ai/claude-agent-sdk');
    const createWordDocument = tool(
      'create_word_document',
      DESCRIPTION,
      {
        file_path: z.string().describe('Name of the new file in the project folder, ending in .docx.'),
        content: z.string().describe('The whole document as Markdown.'),
      },
      async (args) => {
        try {
          const name = await saveWordDocument(projectFolder, args.file_path, args.content);
          return { content: [{ type: 'text', text: `Saved the Word document ${name}.` }] };
        } catch (err) {
          return { content: [{ type: 'text', text: err instanceof Error ? err.message : String(err) }], isError: true };
        }
      },
    );
    return { [SERVER_NAME]: createSdkMcpServer({ name: SERVER_NAME, tools: [createWordDocument], alwaysLoad: true }) };
  } catch {
    return {};
  }
}
