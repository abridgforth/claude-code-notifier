class TabInputWebview { constructor(v){this.viewType=v;} }
const m = module.exports = {
  TabInputWebview,
  window: { state: { focused: true }, tabGroups: { activeTabGroup: { activeTab: null }, all: [] } },
  env: { appName: 'Visual Studio Code' },
};
m.window.tabGroups.all.push(m.window.tabGroups.activeTabGroup);
