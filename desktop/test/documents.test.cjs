// Server chats and chats on this computer make Word documents with the same tool.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const { documentServer, WORD_TOOL } = require('../dist/local/documents.js');
const { evaluateLocalTool } = require('../dist/local/policy.js');

const MARKDOWN = "# 泰国 BOI\n\n第一行\n第二行 **重点** `x` [站点](https://example.com)\n\n1. 一\n   - 子项\n2. 二\n\n文字\n\n1. 新\n\n> 引用\n\n| 甲 | 乙 |\n|---|---|\n| 1 | 2 |\n\n---\n\n```\na = 1\n  b\n```\n";

/** The files in a zip archive, as text. */
function unzip(data) {
  const files = {};
  let at = data.readUInt32LE(data.lastIndexOf(Buffer.from('PK\x05\x06', 'latin1')) + 16);
  while (data.readUInt32LE(at) === 0x02014b50) {
    const [nameLength, extra, comment] = [28, 30, 32].map((n) => data.readUInt16LE(at + n));
    const local = data.readUInt32LE(at + 42);
    const start = local + 30 + data.readUInt16LE(local + 26) + data.readUInt16LE(local + 28);
    const body = data.subarray(start, start + data.readUInt32LE(at + 20));
    files[data.toString('utf8', at + 46, at + 46 + nameLength)] =
      (data.readUInt16LE(at + 10) === 8 ? zlib.inflateRawSync(body) : body).toString('utf8');
    at += 46 + nameLength + extra + comment;
  }
  return files;
}

test('the Word tool matches the server and saves a real .docx file', async () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ctu-word-'));
  try {
    let word;
    const sdk = { tool: (name, description, schema, run) => (word = { name, description, run }), createSdkMcpServer: (o) => o };
    assert.equal(documentServer(sdk, await import('zod'), folder).vai_docs.tools.length, 1);
    assert.equal(WORD_TOOL, `mcp__vai_docs__${word.name}`);
    const python = fs
      .readFileSync(path.join(__dirname, '../../backend/app/claude/documents.py'), 'utf8')
      .replace(/"\r?\n\s+"/g, '');
    assert.ok(python.includes(word.description), 'described differently on the server');

    const done = await word.run({ file_path: '泰国 5条.docx', content: MARKDOWN });
    assert.equal(done.isError, undefined, done.content[0].text);
    const zip = unzip(fs.readFileSync(path.join(folder, '泰国 5条.docx')));
    const xml = zip['word/document.xml'];
    for (const piece of ['泰国 BOI', 'Heading1', '第二行', '子项', '<w:tbl>', '  b', '<w:hyperlink']) assert.ok(xml.includes(piece), piece);
    assert.match(zip['word/styles.xml'], /w:eastAsia="Microsoft YaHei"/);

    assert.equal((await word.run({ file_path: 'a.doc', content: 'x' })).isError, true);
    assert.equal((await word.run({ file_path: 'a.docx', content: ' ' })).isError, true);
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
});

test('the Word tool cannot write in plan mode', () => {
  const rule = (permissionMode) =>
    evaluateLocalTool({
      toolName: WORD_TOOL, toolInput: { file_path: 'a.docx', content: 'x' }, projectFolder: __dirname,
      blocked: [], permissionMode, allowAcceptEdits: false,
    }).action;
  assert.equal(rule('default'), 'allow');
  assert.equal(rule('plan'), 'deny');
});
