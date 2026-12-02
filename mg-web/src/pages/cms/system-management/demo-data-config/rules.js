export const WEEKDAYS = [
  { value: 1, label: '周一' },
  { value: 2, label: '周二' },
  { value: 3, label: '周三' },
  { value: 4, label: '周四' },
  { value: 5, label: '周五' },
  { value: 6, label: '周六' },
  { value: 7, label: '周日' },
];

export const EXPERIMENT_TYPES = [
  { value: 1, label: '云计算资源实验' },
  { value: 2, label: '云网络资源实验' },
  { value: 3, label: '云环境扫描探测攻击实验' },
  { value: 4, label: '云计算漏洞挖掘与利用实验' },
  { value: 5, label: '云网络拒绝服务攻击实验' },
  { value: 6, label: '新型网络基础实验' },
  { value: 7, label: '新型网络攻防实验' },
];

export function newDemoConfig() {
  return {
    name: '',
    enabled: true,
    rules: {
      month_windows: [{ start_month: '', end_month: '' }],
      weekdays: [1, 2, 3, 4, 5],
      time_windows: [
        { start_time: '08:00', end_time: '11:30' },
        { start_time: '14:40', end_time: '17:40' },
      ],
      student_ids: [],
      teacher_id: '',
      experiment_types: [],
    },
  };
}

export function personLabel(person) {
  if (person.name && person.username && person.name !== person.username) {
    return `${person.name}（${person.username}）`;
  }
  return person.name || person.username || person.id;
}

/**
 * 组织节点只是选择人员的分组，所有叶子节点才是实际学员。
 * 每名学员只展示一次；无法匹配组织的学员仍可从“其他组织”中选择。
 */
export function buildStudentTree(organizations, students, savedIds = []) {
  const members = new Map();
  const known = new Set();
  for (const student of students) {
    if (!student.id || known.has(student.id)) continue;
    known.add(student.id);
    const orgId = student.organization_id;
    if (!members.has(orgId)) members.set(orgId, []);
    members.get(orgId).push({
      key: `user:${student.id}`,
      studentId: student.id,
      label: personLabel(student),
    });
  }

  const visitedOrgs = new Set();
  function buildOrg(org) {
    if (!org || !org.id || visitedOrgs.has(org.id)) return null;
    visitedOrgs.add(org.id);
    const children = (org.children || []).map(buildOrg).filter(Boolean);
    children.push(...(members.get(org.id) || []));
    members.delete(org.id);
    if (!children.length) return null;
    return { key: `org:${org.id}`, label: org.name || org.id, children };
  }

  const result = (organizations || []).map(buildOrg).filter(Boolean);
  const remaining = [];
  for (const users of members.values()) remaining.push(...users);
  if (remaining.length) {
    result.push({
      key: 'group:other',
      label: '其他组织 / 未分配组织',
      children: remaining,
    });
  }

  const missing = [...new Set(savedIds)].filter((id) => !known.has(id));
  if (missing.length) {
    result.push({
      key: 'group:unavailable',
      label: '已不可用学员（请取消选择）',
      children: missing.map((id) => ({
        key: `user:${id}`,
        studentId: id,
        label: id,
        unavailable: true,
      })),
    });
  }
  return result;
}

export function checkedStudentIds(checkedNodes) {
  return [
    ...new Set(
      checkedNodes
        .filter((node) => node.studentId)
        .map((node) => node.studentId),
    ),
  ];
}

export function validateDemoConfig(config, students, teachers) {
  const rules = config.rules;
  if (!config.name.trim() || config.name.trim().length > 128) {
    return '请输入配置名称（最多128个字符）';
  }
  const validMonth = (value) => /^\d{4}-(0[1-9]|1[0-2])$/.test(value || '');
  if (
    !rules.month_windows.length ||
    rules.month_windows.some(
      (window) =>
        !validMonth(window.start_month) ||
        !validMonth(window.end_month) ||
        window.start_month > window.end_month,
    )
  ) {
    return '请填写完整的年月窗口，且起始年月不能晚于终止年月';
  }
  if (!rules.weekdays.length) return '请至少选择一个星期';
  const validTime = (value) => /^([01]\d|2[0-3]):[0-5]\d$/.test(value || '');
  if (
    !rules.time_windows.length ||
    rules.time_windows.some(
      (window) =>
        !validTime(window.start_time) ||
        !validTime(window.end_time) ||
        window.start_time >= window.end_time,
    )
  ) {
    return '请填写有效的每日时段，结束时间须晚于开始时间，不能跨天';
  }
  if (!rules.student_ids.length) return '请至少选择一名学员';
  const availableStudents = new Set(students.map((student) => student.id));
  if (rules.student_ids.some((id) => !availableStudents.has(id))) {
    return '请取消选择已不可用的学员';
  }
  if (!teachers.some((teacher) => teacher.id === rules.teacher_id)) {
    return '请选择一位有效教员';
  }
  if (rules.student_ids.includes(rules.teacher_id)) {
    return '同一配置的教员不能同时作为学员';
  }
  if (!rules.experiment_types.length) return '请至少选择一种实验类型';
  return '';
}
