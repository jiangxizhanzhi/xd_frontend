const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const lodash = require('lodash');

// Keep the project's package.json unchanged while loading its ESM source in Node.
const source = fs.readFileSync(
  path.join(
    __dirname,
    '../src/pages/cms/system-management/demo-data-config/rules.js',
  ),
);
const rules = import(
  `data:text/javascript;base64,${source.toString('base64')}`
);

test('system-config entry is hidden by default, even for administrators', () => {
  const component = fs.readFileSync(
    path.join(__dirname, '../src/pages/cms/system-management/system-config/index.vue'),
    'utf8',
  );
  const script = component
    .match(/<script>([\s\S]*?)<\/script>/)[1]
    .replace(/^import .*;\s*$/gm, '')
    .replace('export default', 'module.exports =');
  const sandbox = {
    module: { exports: {} },
    BaseConfig: {},
    AdvanceConfig: {},
    AuthInfo: {},
    ConfigurationIp: {},
    _: lodash,
  };
  vm.runInNewContext(script, sandbox);
  const visible = sandbox.module.exports.computed.showDemoDataConfigEntry;
  const configuredDefault = JSON.parse(fs.readFileSync(
    path.join(__dirname, '../public/config.json'),
    'utf8',
  ));
  function show(user, configData) {
    return visible.call({ $store: { state: { user, config: { configData } } } });
  }
  assert.equal(configuredDefault.showDemoDataConfigEntry, false);
  assert.equal(show({ is_admin: 1 }, configuredDefault), false);
  assert.equal(show({ is_super_user: 1 }, {}), false);
  assert.equal(show({ is_admin: 1 }, { showDemoDataConfigEntry: true }), true);
  assert.equal(show({ is_super_user: 1 }, { showDemoDataConfigEntry: true }), true);
  assert.equal(show({}, { showDemoDataConfigEntry: true }), false);
  assert.equal(show({ is_admin: 1 }, { showDemoDataConfigEntry: 'true' }), false);
  assert.match(component, /v-if="showDemoDataConfigEntry"/);
});

test('demo-data page keeps its direct URL and system-config permission, without a menu entry', () => {
  const source = fs.readFileSync(
    path.join(__dirname, '../config/routes/cms/system.ts'),
    'utf8',
  );
  const routeSource = source
    .replace(/^import .*;\s*$/gm, '')
    .replace('export default', 'module.exports =');
  const sandbox = { module: { exports: {} }, notice: [] };
  vm.runInNewContext(routeSource, sandbox);
  const route = sandbox.module.exports[0].children.find(
    (item) => item.name === 'demo-data-config',
  );
  assert.equal(route.path, '/admin/system-management/demo-data-config');
  assert.equal(route.meta.module, 'system-config');
  assert.equal(route.meta.breadcrumb.parentName, 'system-config');
  assert.equal(route.meta.hideInMenu, true);
  assert.notEqual(route.meta.auth, false);
});

test('new configurations use the requested weekdays and both daily windows', async () => {
  const { newDemoConfig, EXPERIMENT_TYPES } = await rules;
  const config = newDemoConfig();
  assert.deepEqual(config.rules.weekdays, [1, 2, 3, 4, 5]);
  assert.deepEqual(config.rules.time_windows, [
    { start_time: '08:00', end_time: '11:30' },
    { start_time: '14:40', end_time: '17:40' },
  ]);
  assert.deepEqual(
    EXPERIMENT_TYPES.map((item) => item.value),
    [1, 2, 3, 4, 5, 6, 7],
  );
  config.rules.weekdays.push(7);
  assert.deepEqual(newDemoConfig().rules.weekdays, [1, 2, 3, 4, 5]);
});

test('organization tree groups students by cohort and saves only selected leaves', async () => {
  const { buildStudentTree, checkedStudentIds } = await rules;
  const organizations = [
    {
      id: 'school',
      name: '学校',
      children: [
        { id: '25', name: '25届研究生', children: [] },
        { id: '26', name: '26届研究生', children: [] },
        { id: 'empty', name: '空组织', children: [] },
      ],
    },
  ];
  const students = [
    { id: 'a', name: '学员甲', username: 'alpha', organization_id: '25' },
    { id: 'b', name: '学员乙', username: 'beta', organization_id: '25' },
    { id: 'c', name: '学员丙', username: 'gamma', organization_id: '26' },
    { id: 'd', name: '学员丁', username: 'delta', organization_id: null },
    { id: 'a', name: '学员甲', username: 'alpha', organization_id: '25' },
  ];
  const tree = buildStudentTree(organizations, students);
  const [firstCohort, secondCohort] = tree[0].children;
  assert.equal(firstCohort.label, '25届研究生');
  assert.equal(secondCohort.label, '26届研究生');
  assert.equal(firstCohort.children.length, 2);
  assert.equal(secondCohort.children.length, 1);
  assert.equal(tree[0].children.length, 2);
  assert.equal(tree[1].children[0].studentId, 'd');
  assert.deepEqual(checkedStudentIds([firstCohort, ...firstCohort.children]), [
    'a',
    'b',
  ]);
  assert.deepEqual(
    checkedStudentIds([firstCohort.children[1], secondCohort.children[0]]),
    ['b', 'c'],
  );
});

test('unavailable saved students are visible and must be explicitly removed', async () => {
  const { buildStudentTree, newDemoConfig, validateDemoConfig } = await rules;
  const students = [{ id: 'a', organization_id: '25', username: 'alpha' }];
  const teachers = [{ id: 'teacher', username: 'teacher' }];
  const tree = buildStudentTree([{ id: '25', name: '25届研究生' }], students, [
    'a',
    'gone',
  ]);
  assert.equal(tree[1].key, 'group:unavailable');
  assert.equal(tree[1].children[0].studentId, 'gone');
  assert.equal(tree[1].children[0].unavailable, true);

  const config = newDemoConfig();
  config.name = '春季实验';
  config.rules.month_windows = [
    { start_month: '2026-03', end_month: '2026-06' },
  ];
  config.rules.teacher_id = 'teacher';
  config.rules.experiment_types = [1, 6];
  config.rules.student_ids = ['a', 'gone'];
  assert.match(validateDemoConfig(config, students, teachers), /不可用/);
  config.rules.student_ids = ['a'];
  assert.equal(validateDemoConfig(config, students, teachers), '');
});

test('multiple month and daily windows are preserved and reversed/empty ranges are rejected', async () => {
  const { newDemoConfig, validateDemoConfig } = await rules;
  const config = newDemoConfig();
  const students = [{ id: 'a' }];
  const teachers = [{ id: 't' }];
  config.name = '多时间窗口';
  config.rules.month_windows = [
    { start_month: '2025-12', end_month: '2026-02' },
    { start_month: '2026-04', end_month: '2026-06' },
  ];
  config.rules.weekdays = [1, 3, 7];
  config.rules.student_ids = ['a'];
  config.rules.teacher_id = 't';
  config.rules.experiment_types = [2, 7];
  assert.equal(validateDemoConfig(config, students, teachers), '');
  config.rules.month_windows[1].end_month = '2026-03';
  assert.match(validateDemoConfig(config, students, teachers), /年月/);
  config.rules.month_windows[1].end_month = '2026-06';
  config.rules.time_windows[1].end_time = '08:00';
  assert.match(validateDemoConfig(config, students, teachers), /每日时段/);
  config.rules.time_windows[1].end_time = '17:40';
  config.rules.weekdays = [];
  assert.match(validateDemoConfig(config, students, teachers), /星期/);
});
