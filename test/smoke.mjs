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
    parent: summary('parent', { title: '父会话（子代理在跑）', updatedAt: 750 }),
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

/**
 * Render one "page load": fresh hook state, effects run after the render pass,
 * and the dock re-renders once if they changed state. `remembered` seeds the
 * reminder cache before the load, exactly like a previous page wrote it.
 */
const render = (component, sessions, statuses, options = {}) => {
  storage.clear();
  if (options.remembered) storage.set(UNREAD_KEY, JSON.stringify(options.remembered));
  if (options.rememberedRaw !== undefined) storage.set(UNREAD_KEY, options.rememberedRaw);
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
  const rows = buttons.map((button) => {
    const children = button.props.children;
    const title = children.find((child) => child?.props?.className === 'rsf-row-title');
    const state = children.find((child) => String(child?.props?.className || '').startsWith('rsf-row-state'));
    return {
      title: [].concat(title?.props?.children ?? []).join(''),
      state: [].concat(state?.props?.children ?? []).join(''),
      stateClass: state?.props?.className,
      onClick: button.props.onClick,
    };
  });
  return { texts, sections, rows, rails, styles, pulses };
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

check('working dock keeps the pulsing dot', view.pulses[0]?.props?.className === 'rsf-pulse');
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
  /\.rsf-row-state\.rsf-done\s*\{\s*color:\s*var\(--dsw-alias-label-tertiary\)/.test(css));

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
