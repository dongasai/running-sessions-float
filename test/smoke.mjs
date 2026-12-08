/**
 * Headless smoke test for the browser half.
 *
 * Loads `client.js` in a vm with a minimal React stub, fakes the two standard
 * hooks the slot provides, and renders the registered component as a plain
 * object tree. No DOM, no browser, no dependencies.
 *
 * Run from the repository root: `node test/smoke.mjs`
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const here = dirname(fileURLToPath(import.meta.url));
const clientPath = join(here, '..', 'client.js');
const source = readFileSync(clientPath, 'utf8');

const Fragment = Symbol('Fragment');
// Minimal hook runtime. The dock now owns a reminder cache: it reads storage in
// a `useState` initializer, syncs it from an effect, and re-renders once the
// cache changes. Each `render()` below is a fresh "page load": state cells
// start empty, effects run after the render pass, and one more pass happens
// when they updated state (the dock converges in two).
let hookSlots = [];
let hookCursor = 0;
let hookEffects = [];
let hookDirty = false;

const React = {
  createElement(type, props, ...children) {
    return { type, props: { ...(props || {}), children } };
  },
  Fragment,
  useMemo: (fn) => fn(),
  useCallback: (fn) => fn,
  useState(init) {
    const index = hookCursor++;
    if (hookSlots.length <= index) {
      hookSlots[index] = { value: typeof init === 'function' ? init() : init };
    }
    const cell = hookSlots[index];
    return [cell.value, (next) => {
      const value = typeof next === 'function' ? next(cell.value) : next;
      if (Object.is(value, cell.value)) return;
      cell.value = value;
      hookDirty = true;
    }];
  },
  useEffect(fn) {
    hookEffects.push(fn);
  },
};

/** In-memory localStorage the vm sandbox hands to the plugin. */
const storage = new Map();
const localStorageStub = {
  getItem: (key) => (storage.has(key) ? storage.get(key) : null),
  setItem: (key, value) => { storage.set(key, String(value)); },
  removeItem: (key) => { storage.delete(key); },
};
/** The dock's reminder key — pinned here as part of the storage contract. */
const UNREAD_KEY = 'running-sessions-float:unread';
/** The dock's pin key — pinned here as part of the storage contract. */
const PIN_KEY = 'running-sessions-float:pinned';
/** The 「显示工作区名字」 switch — a view preference, so it must not share a key. */
const SHOW_WORKSPACE_KEY = 'running-sessions-float:show-workspace';
/** The list fold — same kind of view preference, its own key. */
const COLLAPSED_KEY = 'running-sessions-float:collapsed';

let factory;
const sandbox = {
  window: {
    __ModuleLoader__: { load: (entry) => { factory = entry.factory; } },
    localStorage: localStorageStub,
  },
  console,
};
vm.createContext(sandbox);
vm.runInContext(source, sandbox);

const app = factory((name) => {
  if (name === 'react') return React;
  throw new Error('unexpected require ' + name);
});

/** Locale stub that resolves through the dictionaries the plugin registers. */
const locale = {
  dicts: null,
  registered: null,
  register(ns, dicts) {
    this.registered = { ns, dicts };
    this.dicts = dicts;
  },
  subscribe() {
    return () => {};
  },
  bind() {
    return (key) => this.dicts?.zh?.[key] ?? key;
  },
};

const openedIds = [];
let registered;

/**
 * Apply the plugin with a ctx whose `uiWorkspace` lookup is a live getter, so a
 * late-provided service (the real boot order) can be simulated: `workspace.get`
 * stays undefined during apply and is filled in afterwards.
 */
function applyWith(openSession) {
  const workspace = { current: openSession === undefined ? undefined : { openSession } };
  const lookedUp = [];
  const ctx = {
    get(name) {
      lookedUp.push(name);
      if (name === 'locale') return locale;
      if (name === 'uiWorkspace') return workspace.current;
      return undefined;
    },
    effect(fn) { fn(); },
    slots: {
      inject: (_name, fn) => fn(),
      register(spec, component) {
        registered = { spec, component };
        return () => {};
      },
    },
  };
  app.apply(ctx);
  return { component: registered.component, inject: registered.spec.inject, workspace, lookedUp };
}

const applied = applyWith(id => openedIds.push(id));
const component = applied.component;
/** The dock's own `openSession` wrapper from the slot inject face. */
const injectedOpen = applied.inject().openSession;
const lookupsBeforeClick = applied.lookedUp.length;

// The real boot order: `uiWorkspace` is provided by a plugin that loads AFTER
// this one, so it is absent while `apply` runs. The dock must still navigate
// once it shows up — this is the bug where every row was silently dead.
const lateApplied = applyWith(undefined);
const lateOpen = lateApplied.inject().openSession;
const lateLookupsAfterApply = lateApplied.lookedUp.length;
lateApplied.workspace.current = { openSession: id => openedIds.push('late:' + id) };

const summary = (id, patch) => ({
  id,
  displayTitle: patch.title || id,
  updatedAt: patch.updatedAt || 0,
  running: patch.running === true,
  blank: patch.blank === true,
  origin: patch.origin,
  cwd: patch.cwd,
  retainedBy: {},
});

const listState = {
  phase: 'ready',
  ids: ['run', 'approve', 'plan', 'question', 'finished', 'blank', 'sub', 'idle', 'unknown', 'parent'],
  byId: {
    run: summary('run', { title: '运行中的会话', updatedAt: 500, running: true }),
    approve: summary('approve', { title: '等审批', updatedAt: 900 }),
    plan: summary('plan', { title: '等计划审', updatedAt: 800 }),
    question: summary('question', { title: '等回答', updatedAt: 700 }),
    finished: summary('finished', { title: '刚结束', updatedAt: 850 }),
    blank: summary('blank', { title: '空白', updatedAt: 950, running: true, blank: true }),
    sub: summary('sub', { title: '子代理', updatedAt: 940, running: true, origin: 'subagent' }),
    idle: summary('idle', { title: '空闲', updatedAt: 930, running: false }),
    unknown: summary('unknown', { title: '未知待办', updatedAt: 600 }),
    parent: summary('parent', { title: '父会话（子代理在跑）', updatedAt: 750, cwd: '/data/ai/dsh/running-sessions-float' }),
  },
  // Same shape as the official workspace's `runningChildCount` input: a parent's
  // own turn is over, but `sub` in its catalog is running in the status snapshot.
  projectionsBySession: {
    parent: { values: { subagentCatalog: [{ id: 'sub' }] } },
  },
};
const statusState = new Map([
  ['approve', { running: false, pendingInteraction: { kind: 'approval' } }],
  ['plan', { running: false, pendingInteraction: { kind: 'plan-review' } }],
  ['question', { running: false, pendingInteraction: { kind: 'question' } }],
  ['unknown', { running: false, pendingInteraction: { kind: 'permission' } }],
  ['finished', { running: false, pendingInteraction: undefined, completionUnread: true }],
]);

/** No Workspace membership published — the default every render starts from. */
const emptyWorkspaces = { items: [], phase: 'ready', state: 'idle', archivedSessionIds: [], pinnedSessionIds: [] };

/**
 * Workspace membership shaped like the real `useWorkspaces` snapshot:
 * `items[].sessionIds` decides ownership, `items[].title` is the label. `parent`
 * sits outside any Workspace and only carries a `cwd`, which is the official
 * ungrouped fallback; `idle` carries the automatic first-use title, which must
 * read as the localized default name instead of the raw segment.
 */
const workspaceState = {
  items: [
    { workspaceId: 'w1', path: '/data/ai', title: 'ai 工作区', sessionIds: ['run', 'finished'] },
    { workspaceId: 'w2', path: '/home/dongasai/daimaduan', title: 'daimaduan', sessionIds: ['approve'] },
    { workspaceId: 'w3', path: '/home/dongasai/Documents/deepseek-harness/default-workspace', title: 'default-workspace', sessionIds: ['plan'] },
  ],
  phase: 'ready',
  state: 'idle',
  archivedSessionIds: [],
  pinnedSessionIds: [],
};

/**
 * Render one "page load": fresh hook state, effects run after the render pass,
 * and the dock re-renders once if they changed state. `remembered` seeds the
 * reminder cache before the load, exactly like a previous page wrote it.
 */
const render = (component, sessions, statuses, options = {}) => {
  storage.clear();
  if (options.remembered) storage.set(UNREAD_KEY, JSON.stringify(options.remembered));
  if (options.rememberedRaw !== undefined) storage.set(UNREAD_KEY, options.rememberedRaw);
  if (options.pinned) storage.set(PIN_KEY, JSON.stringify(options.pinned));
  if (options.pinnedRaw !== undefined) storage.set(PIN_KEY, options.pinnedRaw);
  if (options.showWorkspace) storage.set(SHOW_WORKSPACE_KEY, '1');
  if (options.showWorkspaceRaw !== undefined) storage.set(SHOW_WORKSPACE_KEY, options.showWorkspaceRaw);
  if (options.collapsed) storage.set(COLLAPSED_KEY, '1');
  if (options.collapsedRaw !== undefined) storage.set(COLLAPSED_KEY, options.collapsedRaw);
  hookSlots = [];
  hookDirty = false;
  let tree;
  let guard = 0;
  do {
    hookCursor = 0;
    hookEffects = [];
    hookDirty = false;
    tree = component({
      useSessions: (select) => select(sessions),
      useSessionStatus: (select) => select(statuses),
      // Optional standard prop: the dock must render without it (a composition
      // that does not publish Workspace membership) and name rows when it is there.
      ...(options.noWorkspaceHook === true
        ? {}
        : { useWorkspaces: (select) => select(options.workspaces ?? emptyWorkspaces) }),
      openSession: options.openSession,
      locale: options.locale,
      wide: options.wide,
    });
    for (const effect of hookEffects) effect();
    guard += 1;
  } while (hookDirty && guard < 6);
  return tree;
};

/** The ids the dock currently remembers across page loads. */
const rememberedIds = () => {
  const raw = storage.get(UNREAD_KEY);
  return raw === undefined ? [] : JSON.parse(raw);
};
/** The ids the dock currently keeps pinned across page loads. */
const pinnedIds = () => {
  const raw = storage.get(PIN_KEY);
  return raw === undefined ? [] : JSON.parse(raw);
};
/** Whether the 「显示工作区名字」 switch is stored as on. */
const showWorkspaceStored = () => storage.get(SHOW_WORKSPACE_KEY);
/** Whether the list is stored as folded. */
const collapsedStored = () => storage.get(COLLAPSED_KEY);

/** Collect every string below one stub element. */
function textOf(node) {
  if (typeof node === 'string') return node;
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (!node || typeof node !== 'object') return '';
  return textOf(node.props?.children);
}

/** Flatten the stub element tree into sections, buttons, rails, styles, text. */
function inspect(tree) {
  const texts = [];
  const sections = [];
  const buttons = [];
  const rails = [];
  const styles = [];
  const pulses = [];
  const walk = (node) => {
    if (node === null || node === undefined || node === false) return;
    if (typeof node === 'string') { texts.push(node); return; }
    if (Array.isArray(node)) { node.forEach(walk); return; }
    if (typeof node !== 'object') return;
    if (node.type === 'section') sections.push(node);
    if (node.type === 'button') buttons.push(node);
    if (node.type === 'style') styles.push(node);
    if (String(node.props?.className || '').split(/\s+/).includes('rsf-rail')) rails.push(node);
    if (String(node.props?.className || '').split(/\s+/).includes('rsf-pulse')) pulses.push(node);
    walk(node.props?.children);
  };
  walk(tree);
  const rowButtons = buttons.filter((button) => {
    const cls = String(button.props?.className || '');
    return cls.includes('rsf-row') && !cls.includes('rsf-pin');
  });
  const pinButtons = buttons.filter((button) => String(button.props?.className || '').includes('rsf-pin'));
  const showButtons = buttons.filter((button) => String(button.props?.className || '').includes('rsf-wstoggle'));
  const foldButtons = buttons.filter((button) => String(button.props?.className || '')
    .split(/\s+/).includes('rsf-fold'));
  const rows = rowButtons.map((button) => {
    const children = button.props.children;
    const title = children.find((child) => child?.props?.className === 'rsf-row-title');
    const workspace = children.find((child) => child?.props?.className === 'rsf-row-ws');
    const state = children.find((child) => String(child?.props?.className || '').startsWith('rsf-row-state'));
    return {
      title: [].concat(title?.props?.children ?? []).join(''),
      workspace: workspace === undefined ? '' : [].concat(workspace?.props?.children ?? []).join(''),
      state: [].concat(state?.props?.children ?? []).join(''),
      stateClass: state?.props?.className,
      rowTitle: button.props.title || '',
      onClick: button.props.onClick,
    };
  });
  const pins = pinButtons.map((button) => ({
    pressed: button.props['aria-pressed'] === 'true',
    label: button.props['aria-label'] || '',
    title: button.props.title || '',
    onClick: button.props.onClick,
  }));
  const showToggles = showButtons.map((button) => ({
    on: String(button.props?.className || '').includes('rsf-on'),
    pressed: button.props['aria-pressed'] === 'true',
    label: button.props['aria-label'] || '',
    title: button.props.title || '',
    onClick: button.props.onClick,
  }));
  const folds = foldButtons.map((button) => ({
    folded: String(button.props?.className || '').includes('rsf-folded'),
    expanded: button.props['aria-expanded'],
    label: button.props['aria-label'] || '',
    title: button.props.title || '',
    onClick: button.props.onClick,
  }));
  return { texts, sections, rows, pins, showToggles, folds, rails, styles, pulses };
}

const view = inspect(render(component, listState, statusState, { openSession: (id) => openedIds.push(id) }));
const viewCache = rememberedIds();
const empty = inspect(render(component, { ids: ['idle'], byId: { idle: listState.byId.idle } }, new Map()));
const fallback = inspect(render(component, { ids: [], byId: {} }, new Map(), { locale: undefined }));
const noOp = inspect(render(component, listState, statusState, { openSession: undefined }));
const rail = inspect(render(component, listState, statusState, { wide: false }));
const railEmpty = inspect(render(component, { ids: ['idle'], byId: { idle: listState.byId.idle } }, new Map(), { wide: false }));
// Only finished-but-unread rows left: the header must stop claiming activity.
const settled = inspect(render(component,
  { ids: ['finished'], byId: { finished: listState.byId.finished } },
  statusState));
const settledRail = inspect(render(component,
  { ids: ['finished'], byId: { finished: listState.byId.finished } },
  statusState,
  { wide: false }));
// A page reload: the framework's status snapshot no longer carries the fact, the
// dock's reminder does. This is the row that used to vanish on refresh.
const reloaded = inspect(render(component,
  { phase: 'ready', ids: ['finished'], byId: { finished: listState.byId.finished } },
  new Map(),
  { remembered: ['finished'], openSession: (id) => openedIds.push('reloaded:' + id) }));
const reloadedCache = rememberedIds();
const reloadedRail = inspect(render(component,
  { phase: 'ready', ids: ['finished'], byId: { finished: listState.byId.finished } },
  new Map(),
  { remembered: ['finished'], wide: false }));
// ...and it sorts by updatedAt next to live rows instead of floating on top.
const reloadedMixed = inspect(render(component, listState, statusState, { remembered: ['idle'] }));
// Opening the session puts it in the main view: the reminder must go.
const openedMain = inspect(render(component,
  { phase: 'ready', ids: ['finished'], byId: { finished: { ...listState.byId.finished, retainedBy: { mainView: 1 } } } },
  new Map(),
  { remembered: ['finished'] }));
const openedCache = rememberedIds();
// A new run clears it too, same as the framework's own `completionUnread`.
const ranAgain = inspect(render(component,
  { phase: 'ready', ids: ['run'], byId: { run: listState.byId.run } },
  new Map(),
  { remembered: ['run'] }));
const ranAgainCache = rememberedIds();
// The session left the catalog: a ready snapshot prunes the stale reminder.
const goneSession = inspect(render(component, listState, new Map(), { remembered: ['gone'] }));
const goneCache = rememberedIds();
// The first pull has not landed yet: "absent" means nothing, keep the reminder.
const loading = inspect(render(component, { phase: 'pending', ids: [], byId: {} }, new Map(), { remembered: ['finished'] }));
const loadingCache = rememberedIds();
// Corrupt cache: no throw, no phantom row.
const corrupt = inspect(render(component, { phase: 'ready', ids: [], byId: {} }, new Map(), { rememberedRaw: '{not json' }));
const css = view.styles[0]?.props?.dangerouslySetInnerHTML?.__html || '';

let failures = 0;
const check = (name, pass) => {
  console.log((pass ? 'PASS ' : 'FAIL ') + name);
  if (!pass) failures += 1;
};

check('dock class', view.sections[0]?.props?.className === 'rsf-dock');
check('seven rows (blank / subagent / idle filtered)', view.rows.length === 7);
check('rows sorted by updatedAt desc',
  JSON.stringify(view.rows.map((row) => row.title)) ===
  JSON.stringify(['等审批', '刚结束', '等计划审', '父会话（子代理在跑）', '等回答', '未知待办', '运行中的会话']));
check('state labels', JSON.stringify(view.rows.map((row) => row.state)) ===
  JSON.stringify(['等待审批', '已完成', '计划待审', '子智能体运行中', '等待回答', '等待审批', '运行中']));
check('count badge', view.texts.includes('7'));
check('running tone class', view.rows[6]?.stateClass === 'rsf-row-state rsf-live');
check('pending tone class', view.rows[0].stateClass === 'rsf-row-state rsf-warn');
check('finished-unread row keeps a done tone', view.rows[1].stateClass === 'rsf-row-state rsf-done');
view.rows[0].onClick();
check('click forwards the session id', openedIds[0] === 'approve');
view.rows[1].onClick();
check('finished-unread row opens the session too', openedIds[1] === 'finished');
// The row handler and the inject face must be the same path: rendering passes
// `openSession` straight through, so a broken wrapper stays invisible unless the
// injected function itself is exercised.
injectedOpen('approve');
check('injected openSession navigates through uiWorkspace', openedIds.includes('approve') && openedIds.length === 3);
check('apply does not cache uiWorkspace — it is resolved per click',
  !applied.lookedUp.slice(0, lookupsBeforeClick).includes('uiWorkspace'));
lateOpen('finished');
check('a late-provided uiWorkspace still navigates', openedIds.includes('late:finished'));
let injectedThrew = false;
try {
  lateApplied.workspace.current = undefined;
  lateOpen('approve');
} catch {
  injectedThrew = true;
}
check('a missing uiWorkspace degrades to a no-op', injectedThrew === false);

// A parent whose own turn is over but whose subagent is still running is the
// case the official sidebar spins for. The dock used to drop it: the child rows
// are filtered as subagent, and the parent looked idle. Regression coverage.
const parentClicks = [];
const parentView = inspect(render(component, listState, statusState, { openSession: id => parentClicks.push(id) }));
check('a parent with a running subagent gets a live row',
  parentView.rows[3]?.title === '父会话（子代理在跑）' &&
  parentView.rows[3].state === '子智能体运行中' &&
  parentView.rows[3].stateClass === 'rsf-row-state rsf-live');
parentView.rows[3]?.onClick();
check('the parent row opens the parent session', parentClicks[0] === 'parent');
const onlyParent = { phase: 'ready', ids: ['parent'], byId: { parent: listState.byId.parent, sub: listState.byId.sub } };
const stoppedChildView = inspect(render(component,
  { ...onlyParent, projectionsBySession: listState.projectionsBySession },
  new Map([['sub', { running: false }]])));
check('a stopped child drops the parent row', stoppedChildView.rows.length === 0);
const noProjectionView = inspect(render(component, onlyParent, new Map()));
check('no subagent projection degrades to the normal idle filter', noProjectionView.rows.length === 0);
const statusOnlyChildView = inspect(render(component,
  {
    ...onlyParent,
    byId: { parent: listState.byId.parent, sub: { ...listState.byId.sub, running: false } },
    projectionsBySession: listState.projectionsBySession,
  },
  new Map([['sub', { running: true }]])));
check('child status overrides a stale catalog flag',
  statusOnlyChildView.rows.length === 1 && statusOnlyChildView.rows[0].state === '子智能体运行中');
const blankParentView = inspect(render(component,
  {
    ...onlyParent,
    byId: { parent: { ...listState.byId.parent, blank: true }, sub: listState.byId.sub },
    projectionsBySession: listState.projectionsBySession,
  },
  new Map()));
check('blank parents stay filtered even with a running child', blankParentView.rows.length === 0);

check('working dock keeps the state dot', view.pulses[0]?.props?.className === 'rsf-pulse');
check('finished-only dock uses the settled dot',
  settled.pulses[0]?.props?.className === 'rsf-pulse rsf-settled' &&
  settled.rows.length === 1 && settled.rows[0].state === '已完成');
check('empty dock class', empty.sections[0]?.props?.className === 'rsf-dock rsf-empty');
check('empty copy', empty.texts.includes('暂无进行中'));
check('empty state has no count badge', !empty.texts.some((text) => /^\d+$/.test(text)));
check('empty state has no rows', empty.rows.length === 0);
check('zh fallback without locale service', fallback.texts.includes('暂无进行中'));
let threw = false;
try {
  for (const row of noOp.rows) row.onClick();
} catch {
  threw = true;
}
check('missing openSession degrades to a no-op', threw === false);
check('rail mode renders a chip, not the list',
  rail.rails.length === 1 && rail.sections.length === 0 && rail.rows.length === 0);
check('rail chip carries the count',
  rail.rails[0]?.props?.['aria-label'] === '进行中 · 7' && textOf(rail.rails[0]) === '7');
check('rail chip with nothing running has no count',
  railEmpty.rails[0]?.props?.className === 'rsf-rail rsf-idle' && textOf(railEmpty.rails[0]) === '');
check('rail chip settles when only finished-unread rows remain',
  settledRail.pulses[0]?.props?.className === 'rsf-pulse rsf-settled' && textOf(settledRail.rails[0]) === '1');
check('dock CSS is in normal flow, not a fixed overlay',
  !/position:\s*fixed/.test(css) && css.includes('data-slot="sidebar.footer.action"'));
check('finished-unread styling stays on theme tokens',
  /\.rsf-row-state\.rsf-done(?:\s*,\s*\.rsf-row-state\.rsf-muted)?\s*\{\s*color:\s*var\(--dsw-alias-label-tertiary\)/.test(css));
check('pin goes muted when idle and green when pressed',
  /\.rsf-pin\s*\{[^}]*color:\s*var\(--dsw-alias-label-tertiary\)/.test(css) &&
  /\.rsf-pin\[aria-pressed="true"\]\s*\{\s*color:\s*var\(--dsw-alias-state-success-primary\)/.test(css) &&
  !/\.rsf-pin\[aria-pressed="true"\]\s*\{\s*color:\s*var\(--dsw-alias-brand-primary\)/.test(css));

// The reminder cache. The framework's `completionUnread` is per-page memory, so
// a completion observed before a refresh is gone afterwards; the dock keeps its
// own copy so the row survives. These assertions are the bug report in test form.
check('a live completion is written to the reminder cache',
  JSON.stringify(viewCache) === JSON.stringify(['finished']));
check('a remembered completion survives a reload as a done row',
  reloaded.rows.length === 1 && reloaded.rows[0].title === '刚结束' &&
  reloaded.rows[0].state === '已完成' && reloaded.rows[0].stateClass === 'rsf-row-state rsf-done');
check('remembered-only dock settles the header dot',
  reloaded.pulses[0]?.props?.className === 'rsf-pulse rsf-settled');
check('remembered row keeps the reminder across the reload',
  JSON.stringify(reloadedCache) === JSON.stringify(['finished']));
check('remembered row still opens the session', (() => {
  const row = reloaded.rows[0];
  if (!row) return false;
  row.onClick();
  return openedIds.includes('reloaded:finished');
})());
check('remembered rows also show in the rail chip',
  reloadedRail.rails[0]?.props?.['aria-label'] === '进行中 · 1' && textOf(reloadedRail.rails[0]) === '1');
check('remembered rows sort by updatedAt next to live rows',
  reloadedMixed.rows.length === 8 && reloadedMixed.rows[0].title === '空闲');
check('opening the session in the main view drops the reminder',
  openedMain.rows.length === 0 && JSON.stringify(openedCache) === JSON.stringify([]));
check('a new run drops the reminder and reports running',
  ranAgain.rows.length === 1 && ranAgain.rows[0].state === '运行中' &&
  JSON.stringify(ranAgainCache) === JSON.stringify([]));
check('a ready catalog prunes a reminder for a session that is gone',
  JSON.stringify(goneCache) === JSON.stringify([]) && goneSession.rows.length === 2);
check('a still-pending catalog does not prune the reminder',
  JSON.stringify(loadingCache) === JSON.stringify(['finished']) && loading.rows.length === 0);
check('a corrupt reminder cache degrades to the empty dock',
  corrupt.rows.length === 0 && corrupt.sections[0]?.props?.className === 'rsf-dock rsf-empty');

// Pin: dock-local sessions the user wants to keep visible even when idle.
const pinnedIdle = inspect(render(component,
  { phase: 'ready', ids: ['idle'], byId: { idle: listState.byId.idle } },
  new Map(),
  { pinned: ['idle'] }));
check('pinned idle session stays in the dock as muted pinned row',
  pinnedIdle.rows.length === 1 && pinnedIdle.rows[0].title === '空闲' &&
  pinnedIdle.rows[0].state === '已固定' && pinnedIdle.rows[0].stateClass === 'rsf-row-state rsf-muted');
check('pinned idle session does not enlarge the header dot',
  pinnedIdle.pulses[0]?.props?.className === 'rsf-pulse rsf-settled');
check('pinned idle row exposes a pressed pin button',
  pinnedIdle.pins.length === 1 && pinnedIdle.pins[0].pressed === true &&
  /取消固定/.test(pinnedIdle.pins[0].label));

const pinnedRunning = inspect(render(component,
  { phase: 'ready', ids: ['run'], byId: { run: listState.byId.run } },
  new Map(),
  { pinned: ['run'] }));
check('pinned active session keeps its live state and shows pin pressed',
  pinnedRunning.rows.length === 1 && pinnedRunning.rows[0].state === '运行中' &&
  pinnedRunning.rows[0].stateClass === 'rsf-row-state rsf-live' &&
  pinnedRunning.pins[0]?.pressed === true);

const pinToggle = inspect(render(component,
  { phase: 'ready', ids: ['idle'], byId: { idle: listState.byId.idle } },
  new Map(),
  { pinned: ['idle'], openSession: (id) => openedIds.push('pin-open:' + id) }));
pinToggle.pins[0].onClick({ preventDefault() {}, stopPropagation() {} });
check('clicking pin toggles it off and persists to storage',
  JSON.stringify(pinnedIds()) === JSON.stringify([]));
pinToggle.rows[0].onClick();
check('clicking pinned row still opens the session',
  openedIds.includes('pin-open:idle'));

const pinToggleOn = inspect(render(component, listState, statusState));
const approvePin = pinToggleOn.pins[pinToggleOn.rows.findIndex(r => r.title === '等审批')];
approvePin.onClick({ preventDefault() {}, stopPropagation() {} });
check('clicking pin on an unpinned row adds it to storage',
  pinnedIds().includes('approve'));

const pinReload = inspect(render(component,
  { phase: 'ready', ids: ['idle'], byId: { idle: listState.byId.idle } },
  new Map(),
  { pinned: ['idle'] }));
check('pinned id survives reload and is written back',
  pinReload.rows.length === 1 && JSON.stringify(pinnedIds()) === JSON.stringify(['idle']));

const pinGone = inspect(render(component,
  { phase: 'ready', ids: ['run'], byId: { run: listState.byId.run } },
  new Map(),
  { pinned: ['gone'] }));
check('ready catalog prunes pins for sessions that are gone',
  JSON.stringify(pinnedIds()) === JSON.stringify([]) && pinGone.rows.length === 1);

const pinBlank = inspect(render(component,
  { phase: 'ready', ids: ['blank'], byId: { blank: listState.byId.blank } },
  new Map(),
  { pinned: ['blank'] }));
check('blank sessions are not kept by pin',
  pinBlank.rows.length === 0 && JSON.stringify(pinnedIds()) === JSON.stringify([]));

const pinCorrupt = inspect(render(component,
  { phase: 'ready', ids: ['idle'], byId: { idle: listState.byId.idle } },
  new Map(),
  { pinnedRaw: '{not json' }));
check('corrupt pin cache degrades without phantom rows',
  pinCorrupt.rows.length === 0 && pinCorrupt.sections[0]?.props?.className === 'rsf-dock rsf-empty');

const pinRail = inspect(render(component,
  { phase: 'ready', ids: ['idle'], byId: { idle: listState.byId.idle } },
  new Map(),
  { pinned: ['idle'], wide: false }));
check('rail chip counts pinned idle sessions',
  pinRail.rails[0]?.props?.['aria-label'] === '进行中 · 1' && textOf(pinRail.rails[0]) === '1');

// The 「显示工作区名字」 switch. It is a view preference — it must not change
// which rows exist, which state they show, or the count badge; it only prefixes
// the row label with the owning Workspace taken from `useWorkspaces`.
const offView = inspect(render(component, listState, statusState, { workspaces: workspaceState }));
check('the workspace switch is off by default',
  offView.showToggles.length === 1 && offView.showToggles[0].on === false &&
  offView.showToggles[0].pressed === false &&
  /显示工作区名字/.test(offView.showToggles[0].label) &&
  offView.rows.every((row) => row.workspace === ''));
check('rows keep the plain title while the switch is off',
  offView.rows.find((row) => row.title === '运行中的会话')?.rowTitle === '打开这个会话 — 运行中的会话');
check('the switch is a 16px-high sliding switch, not a chip',
  // Track + thumb: a 28×16 track with a radius-999 pill, so the header keeps one
  // line and the control still reads as an on/off switch.
  /\.rsf-wstoggle\s*\{[^}]*width:\s*28px[^}]*height:\s*16px/.test(
    offView.styles[0]?.props?.dangerouslySetInnerHTML?.__html || '') &&
  /\.rsf-wstoggle\s*\{[^}]*border-radius:\s*999px/.test(
    offView.styles[0]?.props?.dangerouslySetInnerHTML?.__html || ''));

const onView = inspect(render(component, listState, statusState, { workspaces: workspaceState, showWorkspace: true }));
check('turning the switch on stores the preference',
  showWorkspaceStored() === '1' && onView.showToggles[0].on === true &&
  onView.showToggles[0].pressed === true && /隐藏工作区名字/.test(onView.showToggles[0].label));
check('the switch does not change rows, states, or the count',
  onView.rows.length === offView.rows.length &&
  onView.rows.map((row) => row.title).join('|') === offView.rows.map((row) => row.title).join('|') &&
  onView.rows.map((row) => row.state).join('|') === offView.rows.map((row) => row.state).join('|') &&
  onView.texts.filter((text) => /^\d+$/.test(text)).join('|') === offView.texts.filter((text) => /^\d+$/.test(text)).join('|'));
check('rows carry the owning Workspace title from useWorkspaces',
  onView.rows.find((row) => row.title === '运行中的会话')?.workspace === 'ai 工作区' &&
  onView.rows.find((row) => row.title === '等审批')?.workspace === 'daimaduan');
check('the automatic first-use Workspace reads as the localized default name',
  onView.rows.find((row) => row.title === '等计划审')?.workspace === '默认工作区');
check('a Session outside every Workspace falls back to its cwd basename',
  onView.rows.find((row) => row.title === '父会话（子代理在跑）')?.workspace === 'running-sessions-float');
check('a Session with no Workspace and no cwd gets no prefix',
  onView.rows.find((row) => row.title === '等回答')?.workspace === '');
check('the row tooltip names the Workspace when it is shown',
  onView.rows.find((row) => row.title === '运行中的会话')?.rowTitle === '打开这个会话 — 工作区 ai 工作区 / 运行中的会话');
check('the switch track turns blue when on, not brand ink',
  // brand-primary resolves to neutral ink in this theme sheet, so a track that
  // must read as blue has to ride the business-blue token — background AND
  // border, so the whole 28×16 pill is blue rather than just an outline.
  /\.rsf-wstoggle\.rsf-on\s*\{[^}]*background:\s*var\(--dsw-alias-state-business-primary\)/.test(
    onView.styles[0]?.props?.dangerouslySetInnerHTML?.__html || '') &&
  /\.rsf-wstoggle\.rsf-on\s*\{[^}]*border-color:\s*var\(--dsw-alias-state-business-primary\)/.test(
    onView.styles[0]?.props?.dangerouslySetInnerHTML?.__html || '') &&
  !/\.rsf-wstoggle\.rsf-on\s*\{[^}]*--dsw-alias-brand-primary/.test(
    onView.styles[0]?.props?.dangerouslySetInnerHTML?.__html || ''));
check('the switch thumb travels the track when on',
  // Off sits 3px from the left, on is translated by the 12px the 28px track
  // leaves over (28 - 2×border - 2×3px inset - 8px thumb = 12px).
  /\.rsf-wstoggle::after\s*\{[^}]*left:\s*3px/.test(
    onView.styles[0]?.props?.dangerouslySetInnerHTML?.__html || '') &&
  /\.rsf-wstoggle\.rsf-on::after\s*\{[^}]*transform:\s*translateX\(12px\)/.test(
    onView.styles[0]?.props?.dangerouslySetInnerHTML?.__html || ''));
check('the switch thumb uses the official switch-thumb token, not a hardcoded white',
  /\.rsf-wstoggle::after\s*\{[^}]*background:\s*var\(--dsw-alias-switch-thumb\)/.test(
    onView.styles[0]?.props?.dangerouslySetInnerHTML?.__html || '') &&
  !/background:\s*(white|#fff|#ffffff)/.test(onView.styles[0]?.props?.dangerouslySetInnerHTML?.__html || ''));
check('the Workspace prefix is muted and the title keeps the primary colour',
  /\.rsf-row-ws\s*\{[^}]*color:\s*var\(--dsw-alias-label-tertiary\)/.test(
    onView.styles[0]?.props?.dangerouslySetInnerHTML?.__html || '') &&
  !/\.rsf-row-title\s*\{[^}]*color:/.test(onView.styles[0]?.props?.dangerouslySetInnerHTML?.__html || ''));
// Clicking the header switch flips it and persists; the same page load must
// then re-render with prefixes without a reload.
const toggled = inspect(render(component, listState, statusState, { workspaces: workspaceState }));
toggled.showToggles[0].onClick();
check('clicking the switch turns it on and stores it',
  showWorkspaceStored() === '1');
// The switch is a header control, not a row action: it must still be there when
// the dock is empty, otherwise there is no way to turn it on before a run starts.
const emptyWithSwitch = inspect(render(component, { ids: ['idle'], byId: { idle: listState.byId.idle } }, new Map(),
  { workspaces: workspaceState }));
check('the switch is reachable in the empty state too',
  emptyWithSwitch.sections[0]?.props?.className === 'rsf-dock rsf-empty' &&
  emptyWithSwitch.showToggles.length === 1);
// A corrupt value must not be read as "on": only the literal '1' counts.
check('a corrupt switch value degrades to off',
  inspect(render(component, listState, statusState,
    { workspaces: workspaceState, showWorkspaceRaw: 'yes' })).showToggles[0].on === false);
// No `useWorkspaces` standard prop at all (a composition that does not publish
// it): the switch must still work, rows simply have no Workspace to name. The
// cwd fallback is NOT a substitute for membership — it stays available, because
// it is the same fact the official browser uses for ungrouped Sessions.
const noHookView = inspect(render(component, listState, statusState, { showWorkspace: true, noWorkspaceHook: true }));
check('a missing useWorkspaces hook does not break the off/on switch',
  noHookView.showToggles[0].on === true && noHookView.rows.length === offView.rows.length &&
  noHookView.rows.find((row) => row.title === '运行中的会话')?.workspace === '' &&
  noHookView.rows.find((row) => row.title === '等审批')?.workspace === '');
// Workspace names must not leak into a session-level filter: the rows are the
// same set whether or not the switch is on, i.e. the prefix is presentation only.
check('Workspace naming never adds or drops rows',
  onView.rows.map((row) => row.title).join('|') === offView.rows.map((row) => row.title).join('|'));

// The footer row must be allowed to wrap: every entry asks for a full line with a
// 100% flex basis, so a non-wrapping row squeezes the official entries out of the
// sidebar. Promote from the component as well, for clients without :has().
const seat = view.sections[0]?.props?.ref;
const closestCalls = [];
const footerStyle = {};
// Real shape: the outlet anchor (display: contents) is the footer row's only
// element child, and the dock plus the official entries are its children. The
// row must be promoted even though it has a single child.
const footerRow = { style: footerStyle, children: [{}] };
const seatNode = {
  closest(selector) {
    closestCalls.push(selector);
    return selector === '[data-slot="sidebar.footer.action"]'
      ? { parentElement: footerRow }
      : null;
  },
};
seat?.(seatNode);
check('dock makes the footer row wrap',
  typeof seat === 'function' && footerStyle.flexWrap === 'wrap' && footerStyle.alignItems === 'stretch');
check('promotion targets the slot anchor, not a hashed host class',
  closestCalls[0] === '[data-slot="sidebar.footer.action"]');
check('promotion works while the anchor is the row\'s only element child',
  footerRow.style.flexWrap === 'wrap' && footerRow.children.length === 1);
seat?.(null);
check('unmount restores the footer row',
  footerStyle.flexWrap === '' && footerStyle.alignItems === '');

check('en dictionary registered', locale.registered?.dicts?.en?.title === 'In progress');

// The list fold. It is a view preference: it hides the rows but must keep the
// header facts (state dot, count, Workspace switch) so the dock still answers
// "is anything running" while taking almost no footer height.
const foldOff = inspect(render(component, listState, statusState, { openSession: (id) => openedIds.push(id) }));
check('the fold button is in the header and starts expanded',
  foldOff.folds.length === 1 && foldOff.folds[0].folded === false &&
  foldOff.folds[0].expanded === 'true' && /收起列表/.test(foldOff.folds[0].label) &&
  foldOff.sections[0]?.props?.className === 'rsf-dock' && foldOff.rows.length === 7);
const foldOn = inspect(render(component, listState, statusState, { collapsed: true }));
check('a folded dock hides the rows but keeps the header facts',
  foldOn.folds.length === 1 && foldOn.folds[0].folded === true &&
  foldOn.folds[0].expanded === 'false' && /展开列表/.test(foldOn.folds[0].label) &&
  foldOn.rows.length === 0 && foldOn.sections.length === 1 &&
  foldOn.sections[0]?.props?.className === 'rsf-dock rsf-folded');check('a folded dock keeps the count, the state dot and the Workspace switch',
  foldOn.texts.includes('7') && foldOn.pulses.length === 1 &&
  foldOn.pulses[0]?.props?.className === 'rsf-pulse' && foldOn.showToggles.length === 1);
// Clicking must flip and persist without a reload, and fold does not touch the
// data: the same rows are there the moment it is reopened.
const foldToggle = inspect(render(component, listState, statusState));
foldToggle.folds[0].onClick();
check('clicking the fold button stores the folded state',
  collapsedStored() === '1' && foldToggle.folds[0].folded === false);
check('the stored fold is what the next page load starts from',
  inspect(render(component, listState, statusState, { collapsed: true })).folds[0]?.folded === true);
// Unfolding deletes the key and brings back exactly the rows the expanded dock had.
const unfoldedAgain = inspect(render(component, listState, statusState, { collapsed: true }));
unfoldedAgain.folds[0].onClick();
check('unfolding clears the stored state and restores the exact same rows',
  collapsedStored() === undefined &&
  inspect(render(component, listState, statusState)).rows.length === foldOff.rows.length &&
  inspect(render(component, listState, statusState)).rows.map((row) => row.title).join('|') ===
    foldOff.rows.map((row) => row.title).join('|'));
// Fold has nothing to hide when the dock is empty, so the control is not offered.
const foldEmpty = inspect(render(component, { ids: ['idle'], byId: { idle: listState.byId.idle } }, new Map(),
  { collapsed: true }));
check('an empty dock shows no fold button',
  foldEmpty.folds.length === 0 && foldEmpty.sections[0]?.props?.className === 'rsf-dock rsf-empty');
// A corrupt value must not hide the rows: only the literal '1' folds.
check('a corrupt fold value degrades to expanded',
  inspect(render(component, listState, statusState, { collapsedRaw: 'yes' })).rows.length === 7);
// The rail is a count chip with no list at all: there is nothing to fold there.
check('rail mode has no fold button',
  inspect(render(component, listState, statusState, { wide: false, collapsed: true })).folds.length === 0);
check('the fold CSS is token-based and does not fix the dock position',
  /\.rsf-fold\s*\{[^}]*color:\s*var\(--dsw-alias-label-tertiary\)/.test(css) &&
  /\.rsf-fold\.rsf-folded::before\s*\{[^}]*transform:\s*rotate\(135deg\)/.test(css) &&
  !/\.rsf-fold\s*\{[^}]*position:\s*fixed/.test(css));
// Direction matters: the chevron must be the top-RIGHT corner rotated -45deg, so
// the tip points up when expanded and down when folded. Keeping bottom+left
// instead produced ◀ / ▶, which reads as "back / forward" in a header that also
// holds the Workspace switch — the first implementation shipped that mistake.
check('the chevron keeps top and right borders, so it points up / down',
  /\.rsf-fold::before\s*\{[^}]*border-bottom-color:\s*transparent/.test(css) &&
  /\.rsf-fold::before\s*{[^}]*border-left-color:\s*transparent/.test(css) &&
  !/\.rsf-fold::before\s*{[^}]*border-right-color:\s*transparent/.test(css));
// Fewer effects: the header dot is static (no breathing pulse) and the controls
// snap instead of tween. The smoke sheet is the only place that can police this.
check('the dock uses no keyframes, animation or transition effects',
  !/@keyframes/.test(css) && !/animation:\s/.test(css) && !/transition:\s/.test(css));

// Package + bundle contract, so a manifest/patch drift fails here instead of at install time.
const root = join(here, '..');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const patchText = readFileSync(join(root, 'cordis.patch.yml'), 'utf8');
const clientId = /id:\s*'([^']+)'/.exec(source)?.[1];
const dicts = locale.registered?.dicts ?? {};
const zhKeys = Object.keys(dicts.zh ?? {}).sort();
const enKeys = Object.keys(dicts.en ?? {}).sort();
check('client id matches package name', clientId === pkg.name);
check('slot is the sidebar foot action slot', registered.spec.name === 'sidebar.footer.action');
check('order places the dock above official footer actions', registered.spec.order < 0);
check('patch inserts this bundle',
  patchText.includes(`id: running-sessions-float`) && patchText.includes(`name: '${pkg.name}'`));
check('files list ships the runtime files',
  ['index.js', 'client.js', 'cordis.patch.yml'].every((file) => pkg.files.includes(file)));
check('zh and en dictionaries have the same keys', JSON.stringify(zhKeys) === JSON.stringify(enKeys));
const usedKeys = [...source.matchAll(/\bt\('([^']+)'\)/g)].map((match) => match[1]);
check('every t() key exists in both dictionaries',
  usedKeys.length > 0 && usedKeys.every((key) => zhKeys.includes(key) && enKeys.includes(key)));
const requires = [...source.matchAll(/require\(\s*'([^']+)'\s*\)/g)].map((match) => match[1]);
check('client bundle only requires react', JSON.stringify(requires) === JSON.stringify(['react']));

console.log(failures === 0 ? 'ALL PASS' : failures + ' FAILED');
process.exitCode = failures === 0 ? 0 : 1;
