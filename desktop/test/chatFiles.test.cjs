const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { copyOldChats, findTranscript } = require('../dist/local/chatFiles.js');
const { classifyShellCommand } = require('../dist/local/policy.js');

const id = (n) => `${String(n).repeat(8)}-0000-4000-8000-000000000000`;
const lines = (sdk, text) => `${JSON.stringify({ type: 'user', sessionId: sdk, message: { content: text } })}\n`;

function setup() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ctu-'));
  const oldRoot = path.join(root, 'old');
  const add = (chat, sdk, text, time) => {
    const dir = path.join(oldRoot, chat, 'projects', 'D--demo');
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `${sdk}.jsonl`);
    fs.writeFileSync(file, lines(sdk, text));
    fs.utimesSync(file, time, time);
    return file;
  };
  const known = {};
  const run = (oldIds) =>
    copyOldChats({
      oldRoot,
      oldIds,
      configDir: path.join(root, '.ctu'),
      isKnown: (chat) => chat in known,
      remember: (chat, sdk) => (known[chat] = sdk),
    });
  const read = (chat) => fs.readFileSync(findTranscript(path.join(root, '.ctu'), known[chat]), 'utf8');
  return { root, oldRoot, add, run, known, read };
}

test('copies every old chat into one folder and leaves the old files alone', async () => {
  const s = setup();
  const first = s.add(id(1), id(7), 'first chat', 1000);
  fs.mkdirSync(path.join(path.dirname(first), id(7), 'tool-results'), { recursive: true });
  fs.writeFileSync(path.join(path.dirname(first), id(7), 'tool-results', 'a.txt'), 'long output');
  s.add(id(2), id(8), 'older try', 1000);
  s.add(id(2), id(9), 'newest', 2000);
  fs.mkdirSync(path.join(s.oldRoot, id(3)), { recursive: true });

  assert.deepStrictEqual(await s.run({ [id(1)]: id(7) }), { copied: 2, failed: 0 });
  assert.deepStrictEqual(s.known, { [id(1)]: id(7), [id(2)]: id(9) });
  const copy = findTranscript(path.join(s.root, '.ctu'), id(7));
  assert.strictEqual(copy, path.join(s.root, '.ctu', 'projects', 'D--demo', `${id(7)}.jsonl`));
  assert.strictEqual(fs.statSync(copy).mtimeMs, 1000_000);
  assert.ok(fs.existsSync(path.join(path.dirname(copy), id(7), 'tool-results', 'a.txt')));
  assert.strictEqual(fs.readFileSync(first, 'utf8'), lines(id(7), 'first chat'));
  assert.deepStrictEqual(await s.run({}), { copied: 0, failed: 0 });
});

test('gives a forked chat its own id, so it does not replace the original', async () => {
  const s = setup();
  s.add(id(1), id(7), 'original', 1000);
  s.add(id(2), id(7), 'fork', 2000);
  await s.run({ [id(1)]: id(7), [id(2)]: id(7) });
  assert.notStrictEqual(s.known[id(1)], s.known[id(2)]);
  assert.strictEqual(s.read(id(1)), lines(id(7), 'original'));
  assert.strictEqual(s.read(id(2)), lines(s.known[id(2)], 'fork'));
});

test('one broken chat does not stop the others', async () => {
  const s = setup();
  fs.mkdirSync(path.join(s.oldRoot, id(1), 'projects', 'D--demo', `${id(7)}.jsonl`), { recursive: true });
  s.add(id(2), id(8), 'fine', 1000);
  assert.deepStrictEqual(await s.run({ [id(1)]: id(7) }), { copied: 1, failed: 1 });
  assert.strictEqual(s.read(id(2)), lines(id(8), 'fine'));
});

test('commands may not read the saved sign-ins', () => {
  assert.strictEqual(classifyShellCommand('cat ~/.ctu/.credentials.json').action, 'deny');
  assert.strictEqual(classifyShellCommand('type %USERPROFILE%\\.ctu\\.credentials.json').action, 'deny');
  assert.strictEqual(classifyShellCommand('ls ~/.ctu').action, 'ask');
});
