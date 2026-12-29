// Scheduled tasks: when they are due, who they belong to, and that one due time means one run.
const test = require('node:test');
const assert = require('node:assert/strict');
const os = require('node:os');
const path = require('node:path');
const { nextRun, readTaskInput } = require('../dist/local/schedule.js');
const { TaskScheduler } = require('../dist/local/scheduler.js');

const at = (...parts) => new Date(...parts).getTime();
const HOUR = 3_600_000;
const input = {
  name: 'Check', prompt: 'Look at the project', folder: path.join(os.tmpdir(), 'demo'), model: 'claude-sonnet-5-6',
  permissionMode: 'default', repeat: 'daily', time: '09:00', weekday: 1,
};

test('the next run follows the clock of this computer', () => {
  const next = (patch, after) => nextRun({ ...input, ...patch }, after);
  const friday = at(2027, 0, 8, 9, 0);
  assert.equal(new Date(friday).getDay(), 5);
  assert.equal(next({}, friday - 1), friday);
  assert.equal(next({}, friday), at(2027, 0, 9, 9, 0));
  assert.equal(next({ repeat: 'weekdays' }, friday), at(2027, 0, 11, 9, 0));
  assert.equal(next({ repeat: 'weekly', weekday: 5 }, friday), at(2027, 0, 15, 9, 0));
  assert.equal(next({ repeat: 'weekly', weekday: 5 }, friday - 1), friday);
  assert.equal(next({ repeat: 'hourly', time: '09:30' }, friday), at(2027, 0, 8, 9, 30));
  assert.equal(next({ repeat: 'hourly', time: '09:30' }, at(2027, 0, 8, 9, 30)), at(2027, 0, 8, 10, 30));
  assert.equal(next({}, at(2027, 11, 31, 10)), at(2028, 0, 1, 9, 0));
  assert.equal(next({ repeat: 'manual' }, friday), null);
});

test('nine o\'clock stays nine o\'clock when the clocks change', () => {
  const zone = process.env.TZ;
  process.env.TZ = 'America/New_York';
  try {
    // The clocks go forward on 14 March 2027.
    const saturday = at(2027, 2, 13, 9, 0);
    const sunday = nextRun(input, saturday);
    if (new Date(saturday).getTimezoneOffset() === new Date(sunday).getTimezoneOffset()) return;
    assert.equal(new Date(sunday).getHours(), 9);
    assert.equal(sunday - saturday, 23 * HOUR);
  } finally {
    if (zone === undefined) delete process.env.TZ;
    else process.env.TZ = zone;
  }
});

test('only complete tasks are accepted', () => {
  assert.deepEqual(readTaskInput({ ...input, extra: 1 }), input);
  for (const patch of [
    { name: ' ' }, { prompt: '' }, { folder: 'demo' }, { model: 'a b' }, { time: '24:00' }, { time: '9:00' },
    { weekday: 7 }, { weekday: '1' }, { repeat: 'often' }, { permissionMode: 'bypassPermissions' },
  ]) assert.equal(readTaskInput({ ...input, ...patch }), null, JSON.stringify(patch));
  assert.equal(readTaskInput(null), null);
});

function setup(saved = []) {
  const world = {
    clock: at(2027, 0, 8, 8, 0), who: 'anna', ready: true, saved, started: [], ended: [], finished: [], answer: null,
  };
  world.open = () => new TaskScheduler({
    load: () => JSON.parse(JSON.stringify(world.saved)),
    save: (tasks) => { world.saved = JSON.parse(JSON.stringify(tasks)); },
    account: async () => world.who,
    canStart: () => world.ready,
    start: async (task, onEnd) => {
      world.savedAtStart = world.saved;
      world.started.push(task.name);
      world.ended.push(onEnd);
      return world.answer ?? { ok: true, sessionId: `s${world.started.length}` };
    },
    finished: (_task, run) => world.finished.push(run.status),
    changed: () => {},
    now: () => world.clock,
  });
  return world;
}

test('a due task runs once, and its result is kept', async () => {
  const world = setup();
  const scheduler = world.open();
  assert.deepEqual(await scheduler.save(null, input), { ok: true });
  await scheduler.tick();
  assert.equal(world.started.length, 0);

  world.clock = at(2027, 0, 8, 9, 0);
  await Promise.all([scheduler.tick(), scheduler.tick()]);
  await scheduler.tick();
  assert.deepEqual(world.started, ['Check']);
  assert.equal(world.savedAtStart[0].nextRunAt, at(2027, 0, 9, 9, 0), 'moved on before the run starts');
  world.ended[0]('done');
  world.ended[0]('failed');
  const [task] = (await scheduler.list()).tasks;
  assert.deepEqual(task.runs.map((run) => [run.status, run.sessionId]), [['done', 's1']]);
  assert.deepEqual(world.finished, ['done']);
});

test('runs missed while the app was closed are made up for once, unless they are old', async () => {
  const world = setup();
  await world.open().save(null, input);
  world.clock = at(2027, 0, 12, 15, 0);
  const later = world.open();
  await later.tick();
  await later.tick();
  assert.equal(world.started.length, 1);
  assert.equal(world.saved[0].nextRunAt, at(2027, 0, 13, 9, 0));

  world.clock = at(2027, 1, 20, 15, 0);
  await world.open().tick();
  assert.equal(world.started.length, 1);
  assert.equal(world.saved[0].nextRunAt, at(2027, 1, 21, 9, 0));
  assert.equal(world.saved[0].runs[0].status, 'stopped', 'the app closed during that run');
});

test('a task belongs to the account that made it', async () => {
  const world = setup();
  const scheduler = world.open();
  await scheduler.save(null, input);
  const { id } = world.saved[0];
  world.clock = at(2027, 0, 8, 9, 0);
  world.who = 'ben';
  await scheduler.tick();
  assert.deepEqual((await scheduler.list()).tasks, []);
  for (const result of [
    await scheduler.runNow(id), await scheduler.remove(id), await scheduler.setEnabled(id, false), await scheduler.save(id, input),
  ]) assert.equal(result.ok, false);
  assert.equal(world.started.length, 0);

  world.who = null; // no connection: it stays due
  await scheduler.tick();
  assert.equal(world.started.length, 0);
  world.who = 'anna';
  await scheduler.tick();
  assert.equal(world.started.length, 1);
});

test('paused tasks and an app that is updating start nothing', async () => {
  const world = setup();
  const scheduler = world.open();
  await scheduler.save(null, input);
  const { id } = world.saved[0];
  await scheduler.setEnabled(id, false);
  world.clock = at(2027, 0, 8, 9, 0);
  await scheduler.tick();
  assert.equal((await scheduler.save(id, { ...input, time: '10:00' })).ok, true);
  assert.equal(world.saved[0].nextRunAt, null, 'editing does not switch it on');
  await scheduler.setEnabled(id, true);
  world.clock = at(2027, 0, 8, 10, 0);
  world.ready = false;
  await scheduler.tick();
  assert.equal(world.started.length, 0);
  world.ready = true;
  await scheduler.tick();
  assert.equal(world.started.length, 1);
});

test('a task does not run twice at the same time, and failures are shown', async () => {
  const world = setup();
  const scheduler = world.open();
  await scheduler.save(null, { ...input, repeat: 'hourly', time: '00:00' });
  const { id } = world.saved[0];
  assert.deepEqual(await scheduler.runNow(id), { ok: true, sessionId: 's1' });
  assert.equal((await scheduler.runNow(id)).ok, false);
  world.clock += HOUR;
  await scheduler.tick();
  assert.equal(world.started.length, 1);
  assert.equal(world.saved[0].runs[0].status, 'skipped');
  world.ended[0]('done');
  world.answer = { ok: false, error: 'No credit' };
  assert.deepEqual(await scheduler.runNow(id), { ok: false, error: 'No credit' });
  assert.deepEqual(world.saved[0].runs.map((run) => run.status), ['failed', 'skipped', 'done']);
  await scheduler.remove(id);
  assert.deepEqual(world.saved, []);
});
