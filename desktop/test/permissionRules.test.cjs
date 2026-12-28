// The Permissions card must only list rules that are really enforced on this computer.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { blockedFolders } = require('../dist/pc/paths.js');
const { classifyShellCommand, evaluateLocalTool } = require('../dist/local/policy.js');

const table = require('../../frontend/src/features/chat/permissionRules.json');

function example(rule, project) {
  const [, tool, inside] = /^([^()]+)(?:\((.*)\))?$/.exec(rule);
  if (tool === 'mcp__*') return ['mcp__github__get_me', {}];
  if (inside === '../**') return [tool, { file_path: path.join(project, '..', 'notes.txt') }];
  if (inside) return [tool, { command: inside === '*' ? 'python app.py' : inside.replace(/ \*$/, '') }];
  return [tool, { file_path: path.join(project, 'a.txt') }];
}

test('the rules shown in the Permissions card match the local policy', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'laconic-rules-'));
  const project = path.join(base, 'project');
  fs.mkdirSync(project);
  try {
    const blocked = blockedFolders(path.join(base, 'home'), { SystemRoot: path.join(base, 'Windows') }, []);
    for (const entry of table.rules.filter((r) => r.local)) {
      const [toolName, toolInput] = example(entry.rule, project);
      const actual = table.modes.local.map(
        (permissionMode) =>
          evaluateLocalTool({ toolName, toolInput, projectFolder: project, blocked, permissionMode, allowAcceptEdits: true })
            .action,
      );
      assert.deepEqual(actual, entry.local, entry.rule);
    }
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
});

test('disk wiping and listing environment secrets are refused, not only asked about', () => {
  for (const command of ['format c:', 'format D: /q', 'dd if=/dev/zero of=/dev/sda', 'gci env:', 'Get-ChildItem env: | sort']) {
    assert.equal(classifyShellCommand(command).action, 'deny', command);
  }
  assert.equal(classifyShellCommand('npm run format').action, 'ask');
});
