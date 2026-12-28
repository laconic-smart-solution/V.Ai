// Server chats and chats on this computer offer Claude the same chat tools, told in the same words.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { taskListServer, TASK_LIST_TOOL, NEXT_STEP_TOOL } = require('../dist/local/taskList.js');

test('the task list and next step tools match the server', async () => {
  const tools = {};
  const sdk = {
    tool: (name, description, schema, run) => (tools[name] = { description, schema, run }),
    createSdkMcpServer: (options) => options,
  };
  const server = taskListServer(sdk, await import('zod')).vai_tasks;
  assert.equal(server.tools.length, 2);
  // Join the Python strings that are split over lines.
  const python = fs
    .readFileSync(path.join(__dirname, '../../backend/app/claude/task_list.py'), 'utf8')
    .replace(/"\r?\n\s+"/g, '');
  for (const [name, full] of [['update_plan', TASK_LIST_TOOL], ['next_step', NEXT_STEP_TOOL]]) {
    assert.equal(full, `mcp__vai_tasks__${name}`);
    assert.ok(python.includes(tools[name].description), `${name} is described differently on the server`);
  }
  const { z } = await import('zod');
  const input = z.object(tools.next_step.schema);
  assert.ok(input.safeParse({ recap: 'Done.', question: 'Push?', answers: ['Yes'] }).success);
  assert.ok(!input.safeParse({ recap: 'Done.', question: 'Push?', answers: [] }).success);
  assert.match((await tools.next_step.run({})).content[0].text, /closing message/);
});
