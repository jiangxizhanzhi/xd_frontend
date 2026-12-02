<template>
  <cb-inner-page :background="true" title="造数配置">
    <div v-if="canManage" class="demo-config-page">
      <p class="page-description">
        按配置补齐实验演示数据，包括实验记录、学员任务和成绩。不启动真实实验环境，生成记录不代表实际训练或考核。
      </p>
      <div class="policy-note">
        <span>每天 00:10 自动补数，时间以服务端时区 {{ timeZone }} 为准。</span>
        <span
          >同一配置的全部窗口取并集，每名学员对每个具体实验模板完成一次；仅补齐截至昨天的到期数据。</span
        >
      </div>
      <cb-alert
        v-if="generationEnabled === false"
        type="warning"
        :closable="false"
        title="服务端造数总开关已关闭。可以修改配置，但不会执行造数。"
        class="global-warning"
      />
      <div v-loading="listLoading" class="config-list">
        <cb-search-table
          :cols="columns"
          :data-source="configs"
          :scroll="{ x: 1300 }"
          :show-index="false"
          :hide-pagin-on-demand="true"
          :show-search-btn="false"
          row-key="id"
        >
          <template v-slot:search>
            <cb-button
              button-type="add"
              :disabled="optionsLoading"
              @click="openEditor()"
              mr
            >
              新增配置
            </cb-button>
            <cb-button
              hollow
              :disabled="listLoading || optionsLoading"
              @click="refresh()"
            >
              刷新
            </cb-button>
          </template>
          <template v-slot:months="{ data }">
            <div
              v-for="(window, index) in data.rules.month_windows"
              :key="index"
              class="range-line"
            >
              {{ window.start_month }} 至 {{ window.end_month }}
            </div>
          </template>
          <template v-slot:weekdays="{ data }">
            <div class="range-line">
              {{ weekdayLabel(data.rules.weekdays) }}
            </div>
          </template>
          <template v-slot:times="{ data }">
            <div
              v-for="(window, index) in data.rules.time_windows"
              :key="index"
              class="range-line"
            >
              {{ window.start_time }} – {{ window.end_time }}
            </div>
          </template>
          <template v-slot:students="{ data }">
            {{ data.rules.student_ids.length }} 人
          </template>
          <template v-slot:teacher="{ data }">
            <div class="range-line">
              {{ teacherLabel(data.rules.teacher_id) }}
            </div>
          </template>
          <template v-slot:types="{ data }">
            <div
              v-for="type in data.rules.experiment_types"
              :key="type"
              class="range-line"
            >
              {{ experimentLabel(type) }}
            </div>
          </template>
          <template v-slot:enabled="{ data }">
            <div class="status-cell">
              <cb-switch
                :value="data.enabled"
                :disabled="!!pending[data.id]"
                @change="toggleConfig(data, $event)"
              />
              <span>{{ data.enabled ? '已启用' : '已停用' }}</span>
            </div>
          </template>
          <template v-slot:operate="{ data }">
            <div class="row-actions">
              <cb-button
                type="text"
                :disabled="optionsLoading || !!pending[data.id]"
                @click="openEditor(data)"
              >
                编辑
              </cb-button>
              <cb-button
                type="text"
                :disabled="
                  !data.enabled ||
                  generationEnabled === false ||
                  !!running[data.id] ||
                  !!pending[data.id]
                "
                @click="runConfig(data)"
              >
                {{ running[data.id] ? '补数中…' : '立即补数' }}
              </cb-button>
              <cb-button
                type="text"
                :disabled="!!pending[data.id] || !!running[data.id]"
                @click="removeConfig(data)"
              >
                删除
              </cb-button>
            </div>
          </template>
        </cb-search-table>
      </div>

      <cb-dialog
        :visible.sync="editorVisible"
        width="min(920px, 96vw)"
        top="5vh"
        :close-on-press-escape="!saving"
        :show-close="!saving"
        append-to-body
        :title="editor.id ? '编辑造数配置' : '新增造数配置'"
      >
        <div v-if="editorVisible" class="config-editor">
          <div class="config-field">
            <label>配置名称 <span class="required">*</span></label>
            <div class="field-content">
              <cb-input
                v-model="editor.name"
                maxlength="128"
                placeholder="例如：春季研一实验"
              />
            </div>
          </div>
          <div class="config-field">
            <label>年月范围 <span class="required">*</span></label>
            <div class="field-content">
              <div
                v-for="(window, index) in editor.rules.month_windows"
                :key="'month-' + index"
                class="window-item"
              >
                <cb-date-picker
                  v-model="window.start_month"
                  type="month"
                  value-format="yyyy-MM"
                  format="yyyy-MM"
                  placeholder="起始年月"
                />
                <span>至</span>
                <cb-date-picker
                  v-model="window.end_month"
                  type="month"
                  value-format="yyyy-MM"
                  format="yyyy-MM"
                  placeholder="终止年月"
                />
                <cb-button
                  type="text"
                  :disabled="editor.rules.month_windows.length === 1"
                  @click="editor.rules.month_windows.splice(index, 1)"
                >
                  移除
                </cb-button>
              </div>
              <cb-button type="text" @click="addMonthWindow()"
                >+ 添加年月窗口</cb-button
              >
              <p class="field-hint">
                包含起始月和终止月，可选择多个连续或不连续的年月窗口。
              </p>
            </div>
          </div>
          <div class="config-field">
            <label>星期 <span class="required">*</span></label>
            <div class="field-content">
              <cb-checkbox-group
                v-model="editor.rules.weekdays"
                class="weekday-choices"
              >
                <cb-checkbox
                  v-for="day in weekdays"
                  :key="day.value"
                  :label="day.value"
                >
                  {{ day.label }}
                </cb-checkbox>
              </cb-checkbox-group>
            </div>
          </div>
          <div class="config-field">
            <label>每日时段 <span class="required">*</span></label>
            <div class="field-content">
              <div
                v-for="(window, index) in editor.rules.time_windows"
                :key="'time-' + index"
                class="window-item"
              >
                <cb-input
                  v-model="window.start_time"
                  type="time"
                  step="60"
                  class="time-window-input"
                  label="开始时间"
                  placeholder="开始时间"
                />
                <span>至</span>
                <cb-input
                  v-model="window.end_time"
                  type="time"
                  step="60"
                  class="time-window-input"
                  label="结束时间"
                  placeholder="结束时间"
                />
                <cb-button
                  type="text"
                  :disabled="editor.rules.time_windows.length === 1"
                  @click="editor.rules.time_windows.splice(index, 1)"
                >
                  移除
                </cb-button>
              </div>
              <cb-button type="text" @click="addTimeWindow()"
                >+ 添加每日时段</cb-button
              >
              <p class="field-hint">
                每场默认 2 小时；不足 2
                小时的时段按时段长度安排，全部记录均在所选时段内。
              </p>
            </div>
          </div>
          <div class="config-field student-field">
            <label>学员 <span class="required">*</span></label>
            <div class="field-content">
              <div class="tree-toolbar">
                <cb-input
                  v-model="studentSearch"
                  placeholder="搜索组织、姓名或账号"
                  clearable
                />
                <span>已选 {{ editor.rules.student_ids.length }} 人</span>
                <cb-button type="text" @click="clearStudents()">清空</cb-button>
              </div>
              <div class="student-tree">
                <cb-tree
                  ref="studentTree"
                  :data="studentTree"
                  :props="{ children: 'children', label: 'label' }"
                  node-key="key"
                  :default-expanded-keys="expandedOrgKeys"
                  :default-checked-keys="checkedKeys"
                  :filter-node-method="filterStudent"
                  :check-strictly="false"
                  check-on-click-node
                  show-checkbox
                  empty-text="没有可选学员"
                  @check="onStudentCheck"
                >
                  <span
                    slot-scope="{ data }"
                    :class="{ 'unavailable-user': data.unavailable }"
                  >
                    {{ data.label }}
                  </span>
                </cb-tree>
              </div>
              <p class="field-hint">
                勾选组织即可选择其所有下级学员，也可逐人调整。保存时记录当前选中的学员名单。
              </p>
            </div>
          </div>
          <div class="config-field">
            <label>教员 <span class="required">*</span></label>
            <div class="field-content">
              <cb-select
                v-model="editor.rules.teacher_id"
                :options="teacherOptions"
                placeholder="请选择教员账号"
                filterable
                width="100%"
              />
            </div>
          </div>
          <div class="config-field">
            <label>实验类型 <span class="required">*</span></label>
            <div class="field-content">
              <cb-checkbox-group
                v-model="editor.rules.experiment_types"
                class="experiment-choices"
              >
                <cb-checkbox
                  v-for="experiment in experimentTypes"
                  :key="experiment.value"
                  :label="experiment.value"
                >
                  {{ experiment.label }}
                </cb-checkbox>
              </cb-checkbox-group>
            </div>
          </div>
          <div class="config-field">
            <label>启用状态</label>
            <div class="field-content enabled-editor">
              <cb-switch v-model="editor.enabled" />
              <span>{{
                editor.enabled ? '启用，参与自动补数' : '停用，不执行补数'
              }}</span>
            </div>
          </div>
          <p v-if="formError" class="form-error" role="alert">
            {{ formError }}
          </p>
        </div>
        <template slot="footer">
          <cb-button :disabled="saving" @click="saveConfig()">{{
            saving ? '保存中…' : '保存'
          }}</cb-button>
          <cb-button
            button-type="cancel"
            :disabled="saving"
            @click="editorVisible = false"
          />
        </template>
      </cb-dialog>
    </div>
    <div v-else class="permission-tip">仅管理员可以管理实验演示数据配置。</div>
  </cb-inner-page>
</template>

<script>
import {
  listDemoConfigs,
  getDemoOptions,
  createDemoConfig,
  updateDemoConfig,
  setDemoConfigEnabled,
  deleteDemoConfig,
  runDemoConfig,
} from '@/api/demo-data-config';
import { getOrgData } from '@/api/user';
import {
  WEEKDAYS,
  EXPERIMENT_TYPES,
  newDemoConfig,
  personLabel,
  buildStudentTree,
  checkedStudentIds,
  validateDemoConfig,
} from './rules';

export default {
  name: 'DemoDataConfig',
  data() {
    return {
      configs: [],
      options: { students: [], teachers: [], generation_enabled: null },
      organizations: [],
      listLoading: false,
      listRequestId: 0,
      optionsLoading: false,
      saving: false,
      editorVisible: false,
      editor: newDemoConfig(),
      studentTree: [],
      checkedKeys: [],
      expandedOrgKeys: [],
      studentSearch: '',
      formError: '',
      pending: {},
      running: {},
      weekdays: WEEKDAYS,
      experimentTypes: EXPERIMENT_TYPES,
      columns: [
        { label: '配置名称', prop: 'name', width: 130 },
        { label: '年月范围', slot: 'months', width: 190 },
        { label: '星期', slot: 'weekdays', width: 135 },
        { label: '每日时段', slot: 'times', width: 125 },
        { label: '学员', slot: 'students', width: 65 },
        { label: '教员', slot: 'teacher', width: 125 },
        { label: '实验类型', slot: 'types', width: 190 },
        { label: '已生成场次', prop: 'generated_rooms', width: 85 },
        { label: '状态', slot: 'enabled', width: 100 },
        { label: '操作', slot: 'operate', width: 155 },
      ],
    };
  },
  computed: {
    canManage() {
      const user = this.$store.state.user || {};
      return !!(Number(user.is_admin) || Number(user.is_super_user));
    },
    generationEnabled() {
      return this.options.generation_enabled;
    },
    timeZone() {
      return this.options.time_zone || 'Asia/Shanghai';
    },
    teacherOptions() {
      const options = this.options.teachers.map((teacher) => ({
        value: teacher.id,
        label: personLabel(teacher),
      }));
      const savedId = this.editor.rules.teacher_id;
      if (savedId && !options.some((option) => option.value === savedId)) {
        options.push({
          value: savedId,
          label: `${savedId}（已不可用）`,
          disabled: true,
        });
      }
      return options;
    },
  },
  watch: {
    canManage(allowed) {
      if (allowed) this.refresh();
    },
    studentSearch(query) {
      if (this.$refs.studentTree) this.$refs.studentTree.filter(query);
    },
  },
  created() {
    if (this.canManage) this.refresh();
  },
  methods: {
    weekdayLabel(values) {
      return this.weekdays
        .filter((day) => values.includes(day.value))
        .map((day) => day.label)
        .join('、');
    },
    teacherLabel(id) {
      const teacher = this.options.teachers.find((person) => person.id === id);
      return teacher ? personLabel(teacher) : id;
    },
    experimentLabel(value) {
      const experiment = this.experimentTypes.find(
        (item) => item.value === value,
      );
      return experiment ? experiment.label : value;
    },
    errorMessage(error) {
      return (
        (error &&
          error.response &&
          error.response.data &&
          error.response.data.message) ||
        (error && error.data && error.data.message) ||
        (error && error.message) ||
        '操作失败，请稍后重试'
      );
    },
    async loadConfigs() {
      const requestId = ++this.listRequestId;
      this.listLoading = true;
      try {
        const configs = await listDemoConfigs();
        if (requestId === this.listRequestId) this.configs = configs || [];
      } catch (error) {
        if (requestId === this.listRequestId)
          this.$message.error(this.errorMessage(error));
      } finally {
        if (requestId === this.listRequestId) this.listLoading = false;
      }
    },
    async loadOptions(includeOrgs = false) {
      this.optionsLoading = true;
      try {
        if (includeOrgs) {
          const [options, orgResponse] = await Promise.all([
            getDemoOptions(),
            getOrgData(),
          ]);
          this.options = options;
          this.organizations = orgResponse.data.data || [];
        } else {
          this.options = await getDemoOptions();
        }
        return true;
      } catch (error) {
        this.$message.error(this.errorMessage(error));
        return false;
      } finally {
        this.optionsLoading = false;
      }
    },
    refresh() {
      if (!this.listLoading) this.loadConfigs();
      if (!this.optionsLoading) this.loadOptions();
    },
    async openEditor(config) {
      if (this.optionsLoading || !(await this.loadOptions(true))) return;
      this.editor = config
        ? JSON.parse(JSON.stringify(config))
        : newDemoConfig();
      this.studentSearch = '';
      this.formError = '';
      this.studentTree = buildStudentTree(
        this.organizations,
        this.options.students,
        this.editor.rules.student_ids,
      );
      this.checkedKeys = this.editor.rules.student_ids.map(
        (id) => `user:${id}`,
      );
      this.expandedOrgKeys = this.studentTree.map((node) => node.key);
      this.editorVisible = true;
    },
    addMonthWindow() {
      this.editor.rules.month_windows.push({ start_month: '', end_month: '' });
    },
    addTimeWindow() {
      this.editor.rules.time_windows.push({ start_time: '', end_time: '' });
    },
    filterStudent(query, data) {
      return (
        !query || data.label.toLowerCase().includes(query.trim().toLowerCase())
      );
    },
    onStudentCheck(node, state) {
      this.editor.rules.student_ids = checkedStudentIds(state.checkedNodes);
    },
    clearStudents() {
      this.$refs.studentTree.setCheckedKeys([]);
      this.editor.rules.student_ids = [];
      this.checkedKeys = [];
    },
    async saveConfig() {
      this.formError = validateDemoConfig(
        this.editor,
        this.options.students,
        this.options.teachers,
      );
      if (this.formError || this.saving) return;
      this.saving = true;
      const payload = JSON.parse(JSON.stringify(this.editor));
      payload.name = payload.name.trim();
      try {
        if (payload.id) {
          await updateDemoConfig(payload.id, payload);
        } else {
          await createDemoConfig(payload);
        }
        this.editorVisible = false;
        this.$message.success('配置已保存，下次补数使用最新规则');
        await this.loadConfigs();
      } catch (error) {
        this.formError = this.errorMessage(error);
      } finally {
        this.saving = false;
      }
    },
    async toggleConfig(config, enabled) {
      if (this.pending[config.id]) return;
      this.$set(this.pending, config.id, true);
      try {
        await setDemoConfigEnabled(config.id, enabled, config.revision);
        this.$message.success(
          enabled ? '已启用配置' : '已停用配置，剩余批次将停止',
        );
      } catch (error) {
        this.$message.error(this.errorMessage(error));
      } finally {
        await this.loadConfigs();
        this.$delete(this.pending, config.id);
      }
    },
    async removeConfig(config) {
      try {
        await this.$confirm(
          '删除该配置将停止后续造数，已生成的实验及成绩不会被删除。确定删除？',
          '删除配置',
          { type: 'warning' },
        );
      } catch (_) {
        return;
      }
      this.$set(this.pending, config.id, true);
      try {
        await deleteDemoConfig(config.id, config.revision);
        this.$message.success('配置已删除');
      } catch (error) {
        this.$message.error(this.errorMessage(error));
      } finally {
        await this.loadConfigs();
        this.$delete(this.pending, config.id);
      }
    },
    async runConfig(config) {
      try {
        await this.$confirm(
          '按当前配置补齐截至昨天的演示数据，已符合条件的实验不会重复生成。确定执行？',
          '立即补数',
          { type: 'warning' },
        );
      } catch (_) {
        return;
      }
      this.$set(this.running, config.id, true);
      try {
        const result = await runDemoConfig(config.id);
        const message = `本次新增 ${result.generated_rooms} 场实验${
          result.message ? '。' + result.message : ''
        }`;
        if (result.stopped || result.message) {
          this.$message.warning(message);
        } else {
          this.$message.success(message);
        }
      } catch (error) {
        this.$message.error(this.errorMessage(error));
      } finally {
        await this.loadConfigs();
        this.$delete(this.running, config.id);
      }
    },
  },
};
</script>

<style lang="scss" scoped>
.demo-config-page {
  min-width: 0;
}
.page-description {
  line-height: 1.7;
  margin: 0 0 12px;
}
.policy-note {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 20px;
  padding: 12px 16px;
  line-height: 1.6;
  background: var(--neutral2, #f5f7fa);
  color: var(--neutral9, #606266);
  margin-bottom: 16px;
}
.global-warning {
  margin-bottom: 16px;
}
.config-list {
  min-height: 180px;
}
.range-line {
  line-height: 1.6;
  white-space: normal;
  word-break: break-word;
}
.status-cell,
.row-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 10px;
}
.config-editor {
  text-align: left;
  max-height: 72vh;
  overflow-y: auto;
  padding: 6px 16px 12px 4px;
}
.config-field {
  display: flex;
  align-items: flex-start;
  gap: 16px;
  margin: 0 0 21px;
}
.config-field > label {
  flex: 0 0 100px;
  text-align: right;
  padding-top: 8px;
  line-height: 20px;
  font-weight: 500;
}
.required,
.form-error,
.unavailable-user {
  color: var(--red-color, #f56c6c);
}
.field-content {
  flex: 1;
  min-width: 0;
}
.window-item {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 8px;
}
.window-item ::v-deep .el-date-editor,
.time-window-input {
  width: 180px;
}
.field-hint {
  margin: 6px 0 0;
  font-size: 12px;
  color: var(--neutral8, #909399);
  line-height: 1.6;
}
.weekday-choices,
.experiment-choices {
  display: flex;
  flex-wrap: wrap;
  gap: 10px 18px;
  padding: 8px 0;
}
.experiment-choices ::v-deep .el-checkbox {
  min-width: 210px;
  margin-right: 0;
}
.tree-toolbar {
  display: flex;
  gap: 12px;
  align-items: center;
  margin-bottom: 8px;
}
.tree-toolbar > span {
  white-space: nowrap;
}
.tree-toolbar ::v-deep .cb-input {
  flex: 1;
}
.student-tree {
  min-height: 120px;
  max-height: 250px;
  overflow: auto;
  border: 1px solid var(--neutral5, #dcdfe6);
  padding: 8px;
}
.enabled-editor {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 36px;
}
.form-error {
  margin: 0 0 8px 116px;
  line-height: 1.6;
}
.permission-tip {
  padding: 20px 0;
}
</style>
