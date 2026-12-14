const path = require('path');
const assert = require('assert');
const vscode = require('vscode');
// Run: see CLAUDE.md. NODE_PATH must point at tests/stub so require('vscode') finds the stub.
const ext = require(path.join(__dirname, '..', 'extension.js'));
const t = ext._test;
t.state.ctx = { extensionPath: path.join(__dirname, '..'), extension: { id: 'abridgforth.notifier-for-claude-code' } }; vscode.env.uriScheme = 'vscode';
const c = { finished: true, needsYou: true, idle: true, skipWhenLooking: true, title: 'chat', body: 'middle', logo: true, buttons: false, sound: true };
// plain
assert.strictEqual(t.plain('## Head\n| a | b |\n|---|---|\n| 1 | 2 |\n- **bold** and `code` [link](http://x)'), 'Head a · b 1 · 2 bold and code link');
// content: question
let n = t.content({ hook_event_name: 'Stop', session_id: 'abc', cwd: 'C:\\x\\proj', last_assistant_message: 'Done.\n\nShould I merge?' }, c, 'My chat');
assert.deepStrictEqual(n, { title: 'My chat', status: 'has a question', lines: ['Should I merge?'], link: 'vscode://anthropic.claude-code/open?session=abc' });
// content: the window number sends the click to the window that has the chat
n = t.content({ hook_event_name: 'Stop', session_id: 'abc', cwd: 'C:\\x\\proj', last_assistant_message: 'Done.' }, c, 'T', '6');
assert.strictEqual(n.link, 'vscode://anthropic.claude-code/open?session=abc&windowId=6');
assert(t.toastXml(n, c).includes('launch="vscode://anthropic.claude-code/open?session=abc&amp;windowId=6"'));
n = t.content({ hook_event_name: 'Stop', cwd: 'C:\\x\\proj', last_assistant_message: 'Done.' }, c, 'T', '6');
assert.strictEqual(n.link, '');
// vscodeWindowNumber
assert.strictEqual(t.vscodeWindowNumber('C:\\Users\\U\\AppData\\Roaming\\Code\\logs\\20261214T042908\\window12\\exthost\\abridgforth.notifier-for-claude-code'), '12');
assert.strictEqual(t.vscodeWindowNumber('/home/u/.config/Code/logs/x/window3/exthost/e'), '3');
assert.strictEqual(t.vscodeWindowNumber(undefined), '');
assert.strictEqual(t.vscodeWindowNumber('C:\\logs\\windows\\exthost'), '');
n = t.content({ hook_event_name: 'Stop', cwd: 'C:\\x\\proj', last_assistant_message: 'Done.\n\nAll merged.' }, c, '');
assert.deepStrictEqual(n, { title: 'proj', status: 'finished', lines: ['Ready for your next message'], link: '' });
n = t.content({ hook_event_name: 'Stop', cwd: 'C:\\x\\proj', last_assistant_message: 'Done.\n\nAll merged.' }, Object.assign({}, c, { body: 'full' }), 'T');
assert.deepStrictEqual(n.lines, ['Done.', 'All merged.']);
n = t.content({ hook_event_name: 'Notification', message: 'Claude needs your permission to use Bash' }, Object.assign({}, c, { body: 'none' }), 'T');
assert.deepStrictEqual([n.status, n.lines], ['needs you', []]);
n = t.content({ hook_event_name: 'Notification', notification_type: 'idle_prompt', message: 'Claude is waiting for your input' }, c, 'T');
assert.strictEqual(n.status, 'is waiting for you');
// xml: no link => background, no file:// to folder
let x = t.toastXml({ title: 'A & B', status: 'S', lines: ['q <1>'], link: '' }, c);
assert(x.startsWith('<toast activationType="protocol" launch="vscode://abridgforth.notifier-for-claude-code/">') && x.includes('A &amp; B') && x.includes('q &lt;1&gt;') && x.includes('appLogoOverride') && !x.includes('vscode://file'));
x = t.toastXml({ title: 'A', status: 'S', lines: [], link: 'vscode://anthropic.claude-code/open?session=a' }, Object.assign({}, c, { buttons: true, sound: false }));
assert(x.includes('activationType="protocol" launch=') && x.includes('Open chat') && x.includes('<audio silent="true"/>') && !x.includes('<group>'));
// macArgs: the helper app's arguments
let a = t.macArgs({ title: 'My chat', status: 'finished', lines: ['Line one', 'Line two'], link: 'vscode://anthropic.claude-code/open?session=abc&windowId=2' }, c, '/x/H.app', '/l/h.log');
assert.deepStrictEqual(a, ['-n', '-g', '-a', '/x/H.app', '--args', '--title', 'My chat', '--subtitle', 'finished', '--body', 'Line one\nLine two', '--link', 'vscode://anthropic.claude-code/open?session=abc&windowId=2', '--log', '/l/h.log']);
a = t.macArgs({ title: 'T', status: 'S', lines: [], link: '' }, Object.assign({}, c, { sound: false }), '/x/H.app', '/l/h.log');
assert(a.includes('--silent') && a[a.indexOf('--link') + 1] === 'vscode://abridgforth.notifier-for-claude-code/' && a[a.indexOf('--body') + 1] === '');
// decide
assert.strictEqual(t.decide({ hook_event_name: 'Stop' }, Object.assign({}, c, { finished: false }), '', true), 'off-finished');
assert.strictEqual(t.decide({ hook_event_name: 'Notification', notification_type: 'idle_prompt' }, Object.assign({}, c, { idle: false }), '', true), 'off-idle');
assert.strictEqual(t.decide({ hook_event_name: 'Notification', notification_type: 'permission_prompt' }, Object.assign({}, c, { needsYou: false }), '', true), 'off-needs-you');
vscode.window.tabGroups.activeTabGroup.activeTab = { label: 'Build the notifier ext…', input: new vscode.TabInputWebview('x') };
assert.strictEqual(t.decide({ hook_event_name: 'Stop' }, c, 'Build the notifier extension', true), 'skip');
assert.strictEqual(t.decide({ hook_event_name: 'Stop' }, c, 'Build the notifier extension', false), 'notify');
assert.strictEqual(t.decide({ hook_event_name: 'Stop' }, c, 'Other chat', true), 'notify');
// split view: the chat shows in another group while a different tab has focus
const groups = vscode.window.tabGroups;
const chatGroup = { activeTab: groups.activeTabGroup.activeTab };
groups.activeTabGroup = { activeTab: { label: 'Extension: Notifier for Claude Code', input: new vscode.TabInputWebview('y') } };
groups.all.splice(0, groups.all.length, chatGroup, groups.activeTabGroup);
assert.strictEqual(t.decide({ hook_event_name: 'Stop' }, c, 'Build the notifier extension', true), 'skip');
chatGroup.activeTab = { label: 'extension.js', input: {} };
assert.strictEqual(t.decide({ hook_event_name: 'Stop' }, c, 'Build the notifier extension', true), 'notify');
groups.activeTabGroup.activeTab = { label: 'Build the notifier ext…', input: new vscode.TabInputWebview('x') };
groups.all.splice(0, groups.all.length, groups.activeTabGroup);
vscode.window.state.focused = false;
assert.strictEqual(t.decide({ hook_event_name: 'Stop' }, c, 'Build the notifier extension', true), 'notify');
// Skip When Showing: the chat's tab is active, VS Code isn't focused
const cs = Object.assign({}, c, { skipWhenShowing: true });
assert.strictEqual(t.decide({ hook_event_name: 'Stop' }, cs, 'Build the notifier extension', true), 'skip');
assert.strictEqual(t.decide({ hook_event_name: 'Stop' }, cs, 'Other chat', true), 'notify');
assert.strictEqual(t.decide({ hook_event_name: 'Stop' }, Object.assign({}, cs, { skipWhenLooking: false }), 'Build the notifier extension', true), 'notify');
// The reasons logged with "notify"
assert.strictEqual(t.notLookingBecause('Build the notifier extension', c), 'VS Code is not focused');
assert.strictEqual(t.notLookingBecause('Build the notifier extension', cs), '');
assert.strictEqual(t.notLookingBecause('', cs), "the chat's title isn't known");
vscode.window.tabGroups.activeTabGroup.activeTab = { label: 'CLAUDE.md', input: {} };
assert.strictEqual(t.notLookingBecause('Build the notifier extension', cs), 'the showing tabs are "CLAUDE.md"');
assert.strictEqual(t.notifyReason(cs, 'Build the notifier extension', true), 'the showing tabs are "CLAUDE.md"');
assert.strictEqual(t.notifyReason(Object.assign({}, c, { skipWhenLooking: false }), 'X', true), 'Skip When Looking is off');
assert.strictEqual(t.notifyReason(c, 'X', false), "no window has the chat's folder");
groups.all.push({ activeTab: { label: 'Other chat', input: new vscode.TabInputWebview('x') } });
assert.strictEqual(t.notLookingBecause('Build the notifier extension', cs), 'the showing tabs are "CLAUDE.md", "Other chat"');
groups.all.pop();
vscode.window.tabGroups.activeTabGroup.activeTab = null;
assert.strictEqual(t.notLookingBecause('X', cs), 'no tab is open');
t.state.lastFinish.set('s1', Date.now());
assert.strictEqual(t.decide({ hook_event_name: 'Notification', notification_type: 'idle_prompt', session_id: 's1' }, c, '', true), 'skip-idle');
// matchingWindows: longest folder first, then the newest entry (a restarted window's old id lingers)
const wins = new Map([
  ['old', { port: 1, folders: ['/u/proj'], lastSeen: 100 }],
  ['new', { port: 2, folders: ['/u/proj'], lastSeen: 200 }],
  ['parent', { port: 3, folders: ['/u'], lastSeen: 300 }],
  ['other', { port: 4, folders: ['/u/other'], lastSeen: 400 }],
]);
assert.deepStrictEqual(t.matchingWindows(wins, '/u/proj/sub').map((w) => w.id), ['new', 'old', 'parent']);
assert.deepStrictEqual(t.matchingWindows(wins, 'C:\\U\\Proj').map((w) => w.id), []);
assert.deepStrictEqual(t.matchingWindows(new Map([['w', { port: 1, folders: ['C:\\U\\Proj'], lastSeen: 1 }]]), 'c:\\u\\proj\\x').map((w) => w.id), ['w']);
assert.deepStrictEqual(t.matchingWindows(wins, '/u/projector').map((w) => w.id), ['parent']);
assert.deepStrictEqual(t.matchingWindows(wins, undefined), []);
console.log('all passed');
// linuxArgs: notify-send's arguments; the body is escaped for markup
t.state.ctx.extensionPath = path.join(__dirname, '..');
a = t.linuxArgs({ title: 'My chat', status: 'finished', lines: ['a < b & c'], link: 'x' }, c, '/i.png');
assert.deepStrictEqual(a.slice(1), ['--wait', '--action=default=Open chat', '--icon=/i.png', '--', 'My chat', 'finished\na &lt; b &amp; c']);
a = t.linuxArgs({ title: 'T', status: 'S', lines: [], link: '' }, Object.assign({}, c, { buttons: true }), '');
assert(a.includes('--action=open=Open chat') && !a.some((x) => x.startsWith('--icon')) && a[a.length - 1] === 'S');
// kwinScript: the folder name is quoted for JavaScript
const ks = t.kwinScript('my "proj"');
assert(ks.startsWith('const name = "my \\"proj\\"";') && ks.includes('activeWindow'));
console.log('linux ok');
