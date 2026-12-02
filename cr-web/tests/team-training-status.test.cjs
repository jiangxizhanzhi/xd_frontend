const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const lodash = require('lodash');

const root = path.join(__dirname, '../src');
const pages = 'pages/web/experimental-management';
const response = (status) => ({ data: { data: { training_status: status } } });

function evaluate(source, globals = {}) {
  const sandbox = { module: { exports: {} }, ...globals };
  const script = source.replace(
    /^import\s+([\s\S]*?)\s+from\s+(['"])[^'"]+\2[ \t]*;?[ \t]*(?:\/\/[^\n]*)?$/gm,
    (_, imports) => {
      imports.replace(/[{}]/g, '').split(',').forEach((name) => {
        const binding = name.trim().split(/\s+as\s+/).pop();
        if (binding && !(binding in sandbox)) {
          sandbox[binding] = {};
        }
      });
      return '';
    },
  );
  vm.runInNewContext(script, sandbox);
  return sandbox.module.exports;
}

const { mergeTrainingStatus } = evaluate(
  fs.readFileSync(path.join(root, pages, 'training-status.js'), 'utf8')
    .replace('export function', 'function') +
    '\nmodule.exports = { mergeTrainingStatus };',
);

function component(file, globals = {}) {
  const source = fs.readFileSync(path.join(root, pages, file), 'utf8');
  return evaluate(
    source.match(/<script>([\s\S]*?)<\/script>/)[1]
      .replace('export default', 'module.exports ='),
    { mergeTrainingStatus, _: lodash, ...globals },
  );
}

function instance(options, overrides = {}) {
  const context = {
    $t: (key) => key,
    $route: { name: 'group-training', params: { resource_id: 'room' } },
    $set: (object, key, value) => { object[key] = value; },
    $refs: {},
    $message: { success() {} },
  };
  Object.assign(context, options.data.call(context));
  Object.keys(options.methods).forEach((name) => {
    context[name] = options.methods[name].bind(context);
  });
  Object.entries(options.computed || {}).forEach(([name, getter]) => {
    Object.defineProperty(context, name, { get: getter.bind(context) });
  });
  return Object.assign(context, { resource_id: 'room' }, overrides);
}

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

test('training status is monotonic even with stale detail responses and socket messages', () => {
  assert.equal(mergeTrainingStatus(null, 0), 0);
  assert.equal(mergeTrainingStatus(0, '1'), 1);
  assert.equal(mergeTrainingStatus(1, 0), 1);
  assert.equal(mergeTrainingStatus(2, 1), 2);
  assert.equal(mergeTrainingStatus(null, null), null);
  assert.equal(mergeTrainingStatus(1, 'invalid'), 1);
});

test('start and end send explicit target status instead of toggling a stale state', async () => {
  const calls = [];
  const api = evaluate(
    fs.readFileSync(path.join(root, 'api/web/team-training.js'), 'utf8')
      .replace(/^export\s+\{/m, 'module.exports = {'),
    { request: { post: (...args) => { calls.push(args); return Promise.resolve(); } } },
  );
  const data = { resource_id: 'room' };
  await api.startTrainingApi(data);
  await api.endTrainingApi(data);
  assert.deepEqual(calls.map(([url, body]) => [url, body.training_status]), [
    ['/cr/team_train/room/start_end_team', 1],
    ['/cr/team_train/room/start_end_team', 2],
  ]);
  assert.deepEqual(data, { resource_id: 'room' });
});

test('teacher updates buttons and shared detail state, with duplicate clicks suppressed', async () => {
  const confirmation = deferred();
  const messages = [];
  let starts = 0;
  let ends = 0;
  const options = component('teacher-detail/index.vue', {
    startTrainingApi: async () => { starts += 1; return response(1); },
    endTrainingApi: async () => { ends += 1; return response(2); },
  });
  const teacher = instance(options, {
    $confirm: () => confirmation.promise,
    $message: { success: (message) => messages.push(message) },
    crEventData: { data: { training_status: 0 } },
  });
  assert.equal(teacher.sceneStatus, false);
  teacher.applyTrainingStatus(0);
  assert.equal(teacher.isStart, true);

  const first = teacher.startTraining();
  await teacher.startTraining();
  assert.equal(teacher.statusChanging, true);
  confirmation.resolve();
  await first;
  assert.equal(starts, 1);
  assert.equal(teacher.statusChanging, false);
  assert.equal(teacher.training_status, 1);
  assert.equal(teacher.crEventData.data.training_status, 1);
  assert.equal(teacher.sceneStatus, true);
  teacher.applyTrainingStatus(0);
  assert.equal(teacher.training_status, 1);

  await teacher.endTraining();
  assert.equal(ends, 1);
  assert.equal(teacher.crEventData.data.training_status, 2);
  assert.equal(teacher.isEnd, true);
  assert.equal(teacher.sceneStatus, false);
  assert.ok(teacher.timeLineUpData > 0);
  assert.deepEqual(messages, ['m.StartTrainingSuccessTips', 'm.TrainingIsOverTips']);
});

test('lost start response is reconciled by reading status, not submitting again', async () => {
  let reads = 0;
  const options = component('teacher-detail/index.vue', {
    startTrainingApi: async () => { throw new Error('response lost'); },
    getSceneStatusApi: async () => { reads += 1; return response(1); },
  });
  const teacher = instance(options, {
    $confirm: async () => {},
    crEventData: { data: { training_status: 0 } },
  });
  teacher.applyTrainingStatus(0);
  await teacher.startTraining();
  assert.equal(reads, 1);
  assert.equal(teacher.training_status, 1);
  assert.equal(teacher.statusChanging, false);
});

test('teacher receives start and end notifications and reconciles on socket reconnect', async () => {
  let handler;
  let closed = false;
  const socket = { close() { closed = true; } };
  const options = component('teacher-detail/index.vue', {
    wsutil: { bind: (_, callback) => { handler = callback; return socket; } },
    getSceneStatusApi: async () => response(0),
    window: { removeEventListener() {} },
  });
  const teacher = instance(options, { crEventData: { data: {} } });
  teacher.marketReportWs();
  await socket.onopen();
  assert.equal(teacher.isStart, true);
  handler({ code: 3, runningStatus: 1 });
  assert.equal(teacher.sceneStatus, true);
  handler({ code: 3, runningStatus: 2 });
  handler({ code: 3, runningStatus: 1 });
  assert.equal(teacher.isEnd, true);
  options.beforeDestroy.call(teacher);
  assert.equal(closed, true);
});

test('student receives state changes, releases unopened overlay and refreshes timeline and task data', async () => {
  let timelineRefreshes = 0;
  let taskRefreshes = 0;
  let current = 1;
  const options = component('student/index.vue', {
    getSceneStatusApi: async () => response(current),
  });
  const student = instance(options, {
    getTimeShaft() { timelineRefreshes += 1; },
    $refs: { taskStudent: { initData() { taskRefreshes += 1; } } },
  });
  student.applyTrainingStatus(0);
  assert.equal(student.isStart, true);
  student.applyTrainingStatus(1);
  assert.equal(student.isStart, false);
  assert.equal(student.runningStatus, 1);
  assert.equal(student.trainDescription.training_status, 1);
  assert.equal(student.crEventData.training_status, 1);
  student.applyTrainingStatus(0);
  assert.equal(student.runningStatus, 1);
  current = 2;
  await student.getTrainStatus(); // polling fallback when the socket is unavailable
  assert.equal(student.isEnd, true);
  assert.equal(student.runningStatus, 2);
  assert.equal(timelineRefreshes, 3);
  assert.equal(taskRefreshes, 3);
});

test('student task socket reports both start and end and requests a refresh on connect', () => {
  let handler;
  let closed = false;
  const socket = { close() { closed = true; } };
  const events = [];
  const options = component('student/components/task-student.vue', {
    wsutil: { bind: (_, callback) => { handler = callback; return socket; } },
  });
  const task = instance(options, { $emit: (...args) => events.push(args) });
  task.studentReportWs();
  socket.onopen();
  handler({ code: 3, runningStatus: 1 });
  handler({ code: 3, running_status: 2 });
  assert.deepEqual(events, [
    ['refresh-training-status'],
    ['training-status-change', 1],
    ['training-status-change', 2],
  ]);
  options.beforeDestroy.call(task);
  assert.equal(closed, true);
});

test('returning to a cached list requests fresh status and ignores superseded list responses', async () => {
  const requests = [];
  const document = { visibilityState: 'visible' };
  const options = component('list.vue', {
    document,
    EXPERIMENTAL_SUBJECT_MANAGEMENT_TYPE: { 'group-training': 15 },
    getTrainListApi: (params) => {
      const request = deferred();
      requests.push({ ...request, params });
      return request.promise;
    },
  });
  const list = instance(options);
  list.searchCondition.search = 'room';
  list.pagination.current_page = 2;
  const older = list.getTrainList();
  list.restoreTrainList({ persisted: true });
  assert.equal(requests.length, 2);
  const row = (status) => ({
    data: { data: { total: 1, list: [
      { resource_id: 'room', training_status: status, training_role_data: { role_data_list: [] } },
    ] } },
  });
  requests[1].resolve(row(1));
  await requests[1].promise;
  requests[0].resolve(row(0));
  await older;
  assert.equal(list.trainList[0].training_status, 1);
  assert.equal(list.loading, false);
  assert.equal(requests[1].params.page, 2);
  assert.equal(requests[1].params.search, 'room');
  assert.equal(requests[1].params.xd_type, 15);
  document.visibilityState = 'hidden';
  await list.refreshTrainList();
  assert.equal(requests.length, 2);
});

test('embedded teacher route uses the same status transitions and ignores stale responses', async () => {
  const options = component('teachers/teacher_home.vue', {
    getLanguage: () => 'zh-CN',
    startTrainingApi: async () => response(1),
    endTrainingApi: async () => response(2),
  });
  const teacher = instance(options, {
    crEventData: { training_status: 0 },
    getTimeLineInfo() {},
  });
  teacher.applyTrainingStatus(0);
  assert.equal(teacher.isStart, true);
  await teacher.operationScene();
  assert.equal(teacher.trainingStatus, 1);
  teacher.applyTrainingStatus(0);
  assert.equal(teacher.crEventData.training_status, 1);
  await teacher.operationScene();
  assert.equal(teacher.trainingStatus, 2);
  assert.equal(teacher.sceneStatus, false);
});
