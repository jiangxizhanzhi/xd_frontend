<template>
  <cb-inner-page :background="true" title="系统配置">
    <div v-if="showDemoDataConfigEntry" class="demo-config-entry">
      <cb-button hollow link-name="demo-data-config">造数配置</cb-button>
    </div>
    <base-config />
<!--    <cb-tabs type="border-card" v-model="activeName" @tab-click="handleClick">-->
<!--      <cb-tab-pane-->
<!--        :label="$t('systemManagement.system.baseConfig')"-->
<!--        name="baseConfig"-->
<!--        ></cb-tab-pane>-->

<!--      <cb-tab-pane-->
<!--        :label="$t('systemManagement.system.advanceConfig')"-->
<!--        name="advanceConfig"-->
<!--        ><advance-config-->
<!--      /></cb-tab-pane>-->
<!--      <cb-tab-pane-->
<!--        :label="$t('systemManagement.system.authInfo')"-->
<!--        name="authInfo"-->
<!--        class="auth-info"-->
<!--        ><auth-info-->
<!--      /></cb-tab-pane>-->
<!--      <cb-tab-pane-->
<!--        :label="$t('configuration.configurationIp')"-->
<!--        name="configurationIp"-->
<!--        v-if="getSingleIpTh && isSuperUser && !showConfigurationIp"-->
<!--      >-->
<!--        <configuration-ip />-->
<!--      </cb-tab-pane>-->
<!--    </cb-tabs>-->
  </cb-inner-page>
</template>

<script>
import BaseConfig from './components/base-config';
import AdvanceConfig from './components/advance-config';
import AuthInfo from './components/auth-info';
import ConfigurationIp from './components/configuration-ip';
export default {
  components: {
    BaseConfig,
    AdvanceConfig,
    AuthInfo,
    ConfigurationIp,
  },
  data() {
    return {
      activeName: 'baseConfig',
      showConfigurationIp: false,
      getSingleIpTh: false,
    };
  },
  computed: {
    showDemoDataConfigEntry() {
      const user = this.$store.state.user || {};
      const configured = _.get(
        this.$store,
        'state.config.configData.showDemoDataConfigEntry',
        false,
      );
      return (
        configured === true &&
        !!(Number(user.is_admin) || Number(user.is_super_user))
      );
    },
    isSuperUser() {
      return _.get(this.$store, 'state.user.is_super_user', 0);
    },
  },
  created() {
    this.getSingleIp();
  },
  methods: {
    handleClick() {},
    getSingleIp() {
      this.$request
        .get('/config/single_ip', null, {
          baseURL: '/api/mp',
        })
        .then((res) => {
          this.showConfigurationIp = _.get(
            res,
            'data.data.public_net_proxy',
            false,
          );
          this.getSingleIpTh = true;
        });
    },
  },
};
</script>
<style scoped>
.demo-config-entry {
  display: flex;
  justify-content: flex-end;
  margin-bottom: 16px;
}
</style>
