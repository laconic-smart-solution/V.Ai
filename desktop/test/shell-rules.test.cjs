// Look-only commands run without asking; everything else still asks, whatever it is wrapped in.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { blockedFolders } = require('../dist/pc/paths.js');
const { evaluateLocalTool, grantKey } = require('../dist/local/policy.js');

const base = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'ctu-shell-')));
const project = path.join(base, 'project');
fs.mkdirSync(path.join(project, 'src'), { recursive: true });
fs.mkdirSync(path.join(base, 'outside'));
fs.symlinkSync(path.join(base, 'outside'), path.join(project, 'link'), 'junction');
test.after(() => fs.rmSync(base, { recursive: true, force: true }));
const blocked = blockedFolders(path.join(base, 'home'), { SystemRoot: path.join(base, 'Windows') }, []);
const run = (command, { tool = 'Bash', granted, mode = 'default' } = {}) =>
  evaluateLocalTool({
    toolName: tool, toolInput: { command }, projectFolder: project, blocked, permissionMode: mode, allowAcceptEdits: true,
    granted: granted && new Set(granted.map((rule) => grantKey(tool, rule))),
  });
const slashes = project.replace(/\\/g, '/');
const outside = path.join(base, 'outside').replace(/\\/g, '/');

test('commands that only look at the project do not ask', () => {
  for (const command of [
    'git status', 'git diff --stat | tail -5', 'git log --oneline -5 && git show HEAD:src/app.ts', 'git diff HEAD~1',
    `cd "${slashes}" && git status --short`, `cd ${slashes}/src && ls -la 2>/dev/null; pwd`, `git -C ${slashes} branch --show-current`,
    'grep -rn "password|a:b" src | head -20', 'rg "x" src 2>&1 | wc -l', "sed -n '10,40p' src/app.ts", 'find . -name "*.ts" | sort -u',
    'cat src/app.ts\nls src', 'node --version', 'echo "a > b; rm x"',
  ]) assert.equal(run(command).action, 'allow', command);
  for (const command of ['Get-ChildItem -Recurse src', 'Get-Content src\\app.ts | Select-String "x"', 'git status 2>$null', `cd '${project}'; ls`]) {
    if (process.platform === 'win32') assert.equal(run(command, { tool: 'PowerShell' }).action, 'allow', command);
  }
});

test('anything that could change, run or reach more still asks', () => {
  for (const command of [
    'git status && rm -rf x', 'git status; rm x', 'git status\nrm x', 'git status & rm x', 'git status | sh', 'cat .env', 'cat src/id_rsa',
    'cat ~/.ssh/id_rsa', 'cat ../outside/a', `cat ${outside}/a`, `cd ${outside} && ls`, 'cd .. && ls', 'cat link/a', 'cd link && ls',
    'cat //server/share/a', 'cat C:a', 'cat /etc/passwd', 'ls > file', 'ls >> file', 'ls 2> file', 'cat < /etc/passwd',
    'echo $(rm x)', 'echo `rm x`', 'echo "$(rm x)"', 'echo "$HOME"', 'cat $HOME/a', 'cat .e*', 'cat {.env,a}', 'cat .en\\v', '(rm x)',
    'find . -delete', 'find . -exec rm {} +', 'find src -fprint out', 'find . "-delete"', 'rg --pre sh x', 'rg --files /etc', 'grep -f /etc/passwd x',
    'grep x src /etc/passwd', 'grep --file=/etc/passwd x', 'grep -R x .', 'sort -o a b', 'uniq a b', "sed -i 's/a/b/' x", "sed -n '1w out' x", "sed -n '1,5p' /etc/passwd",
    'git diff --output=x', 'git diff --outp=x', 'git log --ext-diff', 'git -c core.pager=x log', 'git branch new', 'git branch -d x',
    'git show HEAD:.env', 'git checkout .', 'git stash', 'git push', 'X=1 git status', './git status', 'npm test', 'npm install x', 'python app.py',
    'node -v x', "echo 'open", 'echo "\\"; rm x"',
  ]) assert.notEqual(run(command).action, 'allow', command);
  for (const command of [
    'Get-Content Env:PATH', 'Get-ChildItem HKLM:\\Software', 'Get-Content a,C:\\x', 'Get-Content -Path:C:\\x', 'Get-Content "~\\x"',
    'ls (rm x)', 'ls `; rm x', 'Get-Content Registry::HKLM', 'echo \u201c$(rm x)\u201d', 'git --% status', 'Get-Content C:\\x',
    'Get-Content link\\a', 'Get-Content src\\..\\..\\a', 'Get-Content src\\.env',
  ]) assert.notEqual(run(command, { tool: 'PowerShell' }).action, 'allow', command);
  assert.equal(run('git status', { mode: 'plan' }).action, 'deny');
});

test('"Always allow" covers what was offered and nothing more', () => {
  assert.deepEqual(run('cd src && npm test -- -t x 2>&1 | tail -5').rules, ['npm test *']);
  assert.deepEqual(run('npm run build && git add src').rules, ['npm run build *', 'git add *']);
  assert.deepEqual(run('python app.py --x 1').rules, ['python app.py --x 1']);
  const granted = ['npm test *'];
  assert.equal(run('npm test', { granted }).action, 'allow');
  assert.equal(run('git status && npm test -- --watch', { granted }).action, 'allow');
  for (const command of ['npm test; git push', 'npm test && rm x', 'npm test $(rm x)', 'npm test > x', 'npm testing', 'npm run x', 'npm test\npython a.py']) {
    assert.equal(run(command, { granted }).action, 'ask', command);
  }
  assert.equal(run('npm test', { granted, tool: 'PowerShell' }).action, 'allow');
  assert.equal(run('python app.py 2', { granted: ['python app.py'] }).action, 'ask');
  assert.equal(run('python "a b"', { granted: ['python a b'] }).action, 'ask');
  assert.equal(run('sudo npm test', { granted }).action, 'deny');
  // Deleting, sending, pushing and installing are never offered.
  for (const command of ['rm x', 'mv a b', 'curl https://x', 'git push', 'npm install x', 'git reset --hard', 'npm test && rm x', 'npm publish']) {
    const decision = run(command, { granted: [command] });
    assert.equal(decision.action, 'ask', command);
    assert.equal(decision.allowSessionScope, false, command);
  }
});
