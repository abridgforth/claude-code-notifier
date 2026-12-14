class TabInputWebview { constructor(v){this.viewType=v;} }
module.exports = {
  TabInputWebview,
  window: { state: { focused: true }, tabGroups: { activeTabGroup: { activeTab: null } } },
  env: { appName: 'Visual Studio Code' },
};
