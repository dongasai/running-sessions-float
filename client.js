/**
 * Client half of the running-sessions dock.
 *
 * The dock is one `sidebar.footer.action` entry: it participates in layout at
 * the top of the sidebar's foot action area, above the official footer
 * actions, so it never covers the workspace/session list the way a fixed
 * overlay did. The sidebar collapses to a 56px rail; there the entry becomes a
 * compact count chip instead of a full-width list.
 *
 * Data comes from the framework standard hooks the slot already provides:
 * `useSessions` (session catalog with `displayTitle`/`running`/`updatedAt`) and
 * `useSessionStatus` (live run state plus the pending-user-interaction class and
 * the finished-but-unread flag). Nothing is polled; both hooks are observable
 * snapshots maintained elsewhere.
 */
window.__ModuleLoader__.load({
  id: '@dongasai/running-sessions-float',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useCallback, useEffect, useMemo, useState } = React;

    /** Locale namespace owned by this plugin. */
    const NS = 'local.runningSessions';

    /** Visible copy for the two built-in locales. */
    const DICTS = {
      en: {
        title: 'In progress',
        running: 'Running',
        // The session's own turn is done, but one of its subagents is still
        // working — the official sidebar shows a spinner for exactly this case.
        subagent: 'Subagent running',
        approval: 'Awaiting approval',
        plan: 'Plan review',
        answer: 'Awaiting answer',
        // Same wording and meaning as the host's own session rows: the run
        // stopped while you were elsewhere and the result has not been seen yet.
        done: 'Completed',
        // A dock-local reminder the user asked to keep visible.
        pinned: 'Pinned',
        pin: 'Pin to dock',
        unpin: 'Unpin from dock',
        empty: 'Nothing in progress',
        openHint: 'Open this session',
      },
      zh: {
        title: '进行中',
        running: '运行中',
        // 父会话自己的回合已结束、但子智能体还在跑：官方会话行这时也转圈。
        subagent: '子智能体运行中',
        approval: '等待审批',
        plan: '计划待审',
        answer: '等待回答',
        // 与官方会话行同一措辞：跑完了但结果还没看过（对应 completionUnread）。
        done: '已完成',
        // 用户主动要求留在坞里的会话：即使空闲也不消失。
        pinned: '已固定',
        pin: '固定到坞',
        unpin: '取消固定',
        empty: '暂无进行中',
        openHint: '打开这个会话',
      },
    };

    /** Copy used before the locale service resolves the active language. */
    const FALLBACK = 'zh';

    /**
     * Where the dock remembers 「这个会话在我没看的时候跑完了」.
     *
     * The framework fact (`completionUnread`) only lives in this page's memory:
     * `UiSession` owns a `Set` that is rebuilt on every load, so a completion
     * observed before a refresh is gone afterwards — the official sidebar loses
     * the same badge. The dock keeps its own reminder so the row survives the
     * refresh: ids are written when the status snapshot reports
     * `completionUnread`, and dropped once the session becomes the main view
     * (opened), starts running again, or leaves the catalog. This is a reminder
     * cache, not session state: it never claims a run is live and never
     * overrides the hooks.
     */
    const UNREAD_STORAGE_KEY = 'running-sessions-float:unread';

    /**
     * Where the dock remembers sessions the user pinned to it.
     *
     * Pinning is dock-local (not DSH's global session pin): a pinned session
     * stays visible in this dock even when it is idle, so the user can jump
     * back to it quickly. The cache is only ids, never session content; a pin
     * never fakes running/pending/done state and is pruned when the session
     * leaves the ready catalog.
     */
    const PIN_STORAGE_KEY = 'running-sessions-float:pinned';

    /** The footer element this dock made wrappable, so it can be undone. */
    let promotedContainer = null;

    /**
     * Let the sidebar's footer action row wrap, one full-width entry per line.
     *
     * The slot hands each entry one flex item inside a single `display: flex`
     * row. Every entry in this ecosystem asks for a full line with
     * `flex: 0 0 100%` / `width: 100%` (see the sibling footer plugins), which
     * in a non-wrapping row means "take the whole row and push the others out
     * of the sidebar" — exactly the bug this dock kept causing.
     *
     * Wrapping is the layout those entries were written for: a full-basis item
     * starts a new line, so the dock gets line one and `用量统计` /
     * `会话管理` / search keep their own lines below it. Switching the row to
     * `flex-direction: column` instead is *wrong*: in a column a `100%` basis
     * resolves against the height, so one sibling entry swallows the whole
     * footer (observed: 256 x 139.95).
     *
     * The renderer exposes the slot anchor (`data-slot="sidebar.footer.action"`,
     * `display: contents`), so the anchor's parent is that row — no hashed host
     * class is touched. The CSS `:has()` rule states the same thing
     * declaratively for the first paint; this covers clients without :has().
     *
     * @param node - the mounted dock element, or null when it unmounts.
     * @returns nothing; the effect is on the footer's inline style.
     */
    function promoteFooterContainer(node) {
      if (node === null || node === undefined) {
        if (promotedContainer !== null) {
          promotedContainer.style.flexWrap = '';
          promotedContainer.style.alignItems = '';
          promotedContainer = null;
        }
        return;
      }
      const anchor = typeof node.closest === 'function'
        ? node.closest('[data-slot="sidebar.footer.action"]')
        : null;
      const container = anchor ? anchor.parentElement : null;
      if (!container || !container.style) return;
      container.style.flexWrap = 'wrap';
      container.style.alignItems = 'stretch';
      promotedContainer = container;
    }

    /** Stable ref callback: promotes on mount, restores on unmount. */
    const seatRef = node => promoteFooterContainer(node);

    /**
     * The client's localStorage, or null when it is unavailable (vm smoke test,
     * privacy mode, or a client that throws on the getter itself).
     * @returns the storage, or null.
     */
    function unreadStorage() {
      try {
        return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null;
      } catch {
        return null;
      }
    }

    /**
     * Read the remembered ids. Corrupt or unreadable storage degrades to none —
     * a bad reminder cache must never cost the dock its real rows.
     * @returns remembered session ids, in write order.
     */
    function readRememberedUnread() {
      const storage = unreadStorage();
      if (storage === null) return [];
      try {
        const raw = storage.getItem(UNREAD_STORAGE_KEY);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed)) return [];
        return parsed.filter(id => typeof id === 'string' && id !== '');
      } catch {
        return [];
      }
    }

    /**
     * Persist the remembered ids. A failure (quota, privacy mode) only costs
     * the reminder across reloads; the in-memory row still shows this page.
     * @param ids - ids to keep, in display order.
     */
    function writeRememberedUnread(ids) {
      const storage = unreadStorage();
      if (storage === null) return;
      try {
        if (ids.length === 0) storage.removeItem(UNREAD_STORAGE_KEY);
        else storage.setItem(UNREAD_STORAGE_KEY, JSON.stringify(ids));
      } catch {
        // Ignore: the dock keeps working from React state alone.
      }
    }

    /**
     * Read the dock-pinned ids. Corrupt/unreadable storage degrades to none so
     * a bad cache never breaks the dock.
     * @returns pinned session ids, in write order.
     */
    function readRememberedPinned() {
      const storage = unreadStorage();
      if (storage === null) return [];
      try {
        const raw = storage.getItem(PIN_STORAGE_KEY);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed)) return [];
        return parsed.filter(id => typeof id === 'string' && id !== '');
      } catch {
        return [];
      }
    }

    /**
     * Persist the dock-pinned ids. A failure only costs persistence across
     * reloads; the in-memory pin still applies on this page.
     * @param ids - ids to keep, in display order.
     */
    function writeRememberedPinned(ids) {
      const storage = unreadStorage();
      if (storage === null) return;
      try {
        if (ids.length === 0) storage.removeItem(PIN_STORAGE_KEY);
        else storage.setItem(PIN_STORAGE_KEY, JSON.stringify(ids));
      } catch {
        // Ignore: the dock keeps working from React state alone.
      }
    }

    /**
     * Whether the session currently sits in the main view. Opening a session is
     * exactly what clears the framework's `completionUnread`, so the dock's
     * reminder follows the same rule instead of inventing a "read" flag.
     * @param summary - one entry of the sessions catalog.
     * @returns true when the main view retains the session.
     */
    function inMainView(summary) {
      return Boolean(summary && summary.retainedBy && (summary.retainedBy.mainView || 0) > 0);
    }

    /**
     * Whether a remembered set and a rendered id array hold the same ids.
     * @param set - current reminder set.
     * @param ids - ids that should be remembered.
     * @returns true when nothing changed, so the effect can skip a write.
     */
    function sameIds(set, ids) {
      if (set.size !== ids.length) return false;
      for (const id of ids) if (!set.has(id)) return false;
      return true;
    }

    /**
     * How many subagents of a session are still running.
     *
     * The official sidebar keeps a spinner on a parent row while a child is
     * busy (`runningSubagentCount`, computed from the `subagentCatalog`
     * projection plus the same status snapshot the dock reads). The dock used
     * to look only at the parent's own `running` flag, while filtering child
     * rows out as `origin === 'subagent'` — so a session whose only activity
     * was a running subagent disappeared from the dock entirely. Mirror the
     * official count here: the parent gets one live row, children stay hidden.
     *
     * @param list - the `useSessions` snapshot.
     * @param parentId - session whose children should be counted.
     * @param statuses - the `useSessionStatus` snapshot.
     * @returns number of running children (0 when the projection is absent).
     */
    function runningChildCount(list, parentId, statuses) {
      const catalog = list && list.projectionsBySession
        ? list.projectionsBySession[parentId]?.values?.subagentCatalog
        : undefined;
      if (!Array.isArray(catalog)) return 0;
      let count = 0;
      for (const child of catalog) {
        const id = child && (child.id || child.sessionId);
        if (!id) continue;
        const status = statuses && typeof statuses.get === 'function' ? statuses.get(id) : undefined;
        const running = status && status.running !== undefined
          ? status.running === true
          : Boolean(list.byId && list.byId[id] && list.byId[id].running === true);
        if (running) count += 1;
      }
      return count;
    }

    const CSS = `
/* The sidebar foot lays its action row out as one non-wrapping flex row, so a
   full-width entry squeezes its neighbours (usage stats, session manager) out of
   view. Every footer entry in this ecosystem asks for a full line with a 100%
   flex basis, so the row only has to be allowed to wrap: each entry then gets
   its own line. Do NOT switch it to flex-direction:column — a 100% basis would
   resolve against the height and one sibling would swallow the footer.
   promoteFooterContainer() does the same from JS for clients without :has().
   Both address the slot anchor the renderer exposes (display:contents, so its
   children are the flex items) rather than the shell's hashed class. */
div:has(> [data-slot="sidebar.footer.action"] > .rsf-dock) {
  flex-wrap: wrap;
  align-items: stretch;
}
/* Height is deliberately small: the footer also hosts official entries and the
   settings row, and the sidebar has no scroll of its own — a tall dock would
   push them past the bottom edge. Overflow scrolls inside the list instead. */
.rsf-dock {
  /* Same "I want a whole line" convention as the sibling footer entries. */
  flex: 0 0 100%;
  width: 100%;
  max-height: min(28vh, 200px);
  display: flex;
  flex-direction: column;
  gap: 4px;
  box-sizing: border-box;
  padding: 6px 8px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 10px;
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-primary);
  font-size: 12px;
  line-height: 1.45;
}
/* Idle posture: one thin, unframed line, so an empty dock costs the smallest
   possible slice of the foot area without disappearing entirely. */
.rsf-dock.rsf-empty {
  gap: 0;
  padding: 2px 6px;
  border-color: transparent;
  background: transparent;
}
.rsf-dock.rsf-empty .rsf-head {
  padding: 0;
  gap: 6px;
}
.rsf-dock.rsf-empty .rsf-title {
  font-size: 11px;
  font-weight: 400;
  color: var(--dsw-alias-label-secondary);
}
/* Collapsed rail: the foot is 56px wide and centers one icon, so the entry
   shrinks to a round count chip instead of squeezing the list. */
.rsf-rail {
  flex: none;
  width: 36px;
  height: 36px;
  box-sizing: border-box;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 2px;
  border-radius: 50%;
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}
.rsf-rail.rsf-idle {
  background: transparent;
}
.rsf-head {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 2px 4px;
}
.rsf-pulse {
  flex: none;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--dsw-alias-state-success-primary);
  animation: rsf-pulse 1.8s ease-in-out infinite;
}
.rsf-pulse.rsf-idle {
  width: 6px;
  height: 6px;
  background: var(--dsw-alias-state-idle-primary);
  animation: none;
}
/* Finished-but-unread is a reminder, not activity: the dot stays the "done"
   success color but stops breathing, so the header never claims a run is live.
   It stays 6px so the header height does not jump when the last run ends. */
.rsf-pulse.rsf-settled {
  width: 6px;
  height: 6px;
  animation: none;
}
@keyframes rsf-pulse {
  0%, 100% { opacity: 1; transform: scale(1); }
  50% { opacity: 0.5; transform: scale(0.75); }
}
.rsf-title {
  font-weight: 600;
  font-size: 12px;
}
.rsf-count {
  margin-left: auto;
  min-width: 18px;
  height: 18px;
  padding: 0 6px;
  box-sizing: border-box;
  border-radius: 999px;
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
.rsf-list {
  margin: 0;
  padding: 0;
  list-style: none;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.rsf-item {
  display: flex;
  align-items: center;
  gap: 2px;
}
.rsf-row {
  flex: 1 1 auto;
  width: auto;
  min-width: 0;
  display: flex;
  align-items: baseline;
  gap: 8px;
  padding: 6px 8px;
  box-sizing: border-box;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.rsf-row:hover {
  background: var(--dsw-alias-bg-layer-2);
}
.rsf-row:focus-visible,
.rsf-pin:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: -2px;
}
.rsf-row-title {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.rsf-row-state {
  flex: none;
  font-size: 11px;
  color: var(--dsw-alias-label-secondary);
}
.rsf-row-state.rsf-live {
  color: var(--dsw-alias-state-success-primary);
}
.rsf-row-state.rsf-warn {
  color: var(--dsw-alias-state-warn-primary);
}
.rsf-row-state.rsf-done,
.rsf-row-state.rsf-muted {
  color: var(--dsw-alias-label-tertiary);
}
.rsf-pin {
  flex: none;
  width: 24px;
  height: 24px;
  padding: 0;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--dsw-alias-label-tertiary);
  font: inherit;
  font-size: 12px;
  line-height: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  opacity: 0;
  transition: opacity 120ms ease, color 120ms ease, background-color 120ms ease;
}
.rsf-item:hover .rsf-pin,
.rsf-item:focus-within .rsf-pin,
.rsf-pin[aria-pressed="true"] {
  opacity: 1;
}
.rsf-pin:hover {
  background: var(--dsw-alias-bg-layer-2);
}
.rsf-pin:hover:not([aria-pressed="true"]) {
  color: var(--dsw-alias-label-primary);
}
.rsf-pin[aria-pressed="true"] {
  color: var(--dsw-alias-state-success-primary);
}
`;
    /**
     * Subscribe the calling component to locale switches and expose the
     * namespace-bound translator, falling back to the built-in dictionaries.
     * @param locale - Client locale service, or undefined when unavailable.
     * @returns translate function for this plugin's namespace.
     */
    function useTranslator(locale) {
      const [epoch, setEpoch] = useState(0);
      useEffect(() => {
        if (!locale || typeof locale.subscribe !== 'function') return undefined;
        return locale.subscribe(() => setEpoch(value => value + 1));
      }, [locale]);
      return useMemo(() => {
        if (locale && typeof locale.bind === 'function') {
          const bound = locale.bind(NS);
          if (typeof bound === 'function') return bound;
        }
        return key => DICTS[FALLBACK][key] || DICTS.en[key] || key;
      }, [locale, epoch]);
    }

    /**
     * Classify the pending user interaction a session is blocked on.
     * @param kind - domain-owned presentation discriminator.
     * @param t - translate function.
     * @returns label text and tone class for the row state.
     */
    function pendingLabel(kind, t) {
      const normalized = String(kind || '').toLowerCase();
      if (normalized.indexOf('plan') !== -1) return { text: t('plan'), tone: 'warn' };
      if (normalized.indexOf('approval') !== -1 || normalized.indexOf('permission') !== -1) {
        return { text: t('approval'), tone: 'warn' };
      }
      return { text: t('answer'), tone: 'warn' };
    }

    /**
     * Small pin glyph for the row toggle. Uses currentColor so theme tokens
     * drive it through the button's color.
     * @returns svg element.
     */
    function PinIcon() {
      return h('svg', {
        width: 14,
        height: 14,
        viewBox: '0 0 24 24',
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 2,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        'aria-hidden': true,
        focusable: 'false',
      },
        h('line', { x1: 12, y1: 17, x2: 12, y2: 22 }),
        h('path', { d: 'M9 9V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v5' }),
        h('path', { d: 'M7.5 9h9l1 2-2 2v2l-3.5 2L8.5 15v-2l-2-2 1-2z' }),
      );
    }

    /**
     * The dock. Renders a full-width block in the sidebar foot (wide sidebar)
     * or a round count chip (collapsed rail), never an overlay.
     * @param props - slot owner props (`wide`) + standard hooks, the plugin's
     * inject face, and locale.
     * @returns the dock element, the rail chip, or (wide) an idle strip.
     */
    function RunningSessionsDock(props) {
      const { useSessions, useSessionStatus, openSession, locale, wide } = props;
      const t = useTranslator(locale);
      const list = useSessions(state => state);
      const statuses = useSessionStatus(state => state);
      // Reminders observed by an earlier page load. Seeded synchronously so the
      // first paint after a refresh already has the row, instead of flashing it
      // in one commit later.
      const [remembered, setRemembered] = useState(readRememberedUnread);
      const rememberedUnread = useMemo(() => new Set(remembered), [remembered]);
      // Dock-local pins: user-chosen sessions that stay visible even when idle.
      const [pinned, setPinned] = useState(readRememberedPinned);
      const pinnedSet = useMemo(() => new Set(pinned), [pinned]);

      // Keep the reminder cache in step with the two hooks: a completion seen
      // live is recorded; opening the session (main view), a new run, or the
      // session leaving the catalog drops it. `completionUnread === false` is
      // NOT a drop signal — right after a refresh that is just "unknown here".
      useEffect(() => {
        if (!list || !Array.isArray(list.ids)) return;
        const next = new Set(remembered);
        for (const id of list.ids) {
          const summary = list.byId ? list.byId[id] : undefined;
          if (!summary) continue;
          const status = statuses && typeof statuses.get === 'function' ? statuses.get(id) : undefined;
          const running = status && status.running !== undefined
            ? status.running === true
            : summary.running === true;
          if (inMainView(summary) || running) next.delete(id);
          else if (status && status.completionUnread === true) next.add(id);
        }
        // Only prune once the first catalog pull has landed: before that every
        // id looks absent, and pruning would drop the reminder on every load.
        if (list.phase === 'ready') {
          for (const id of [...next]) if (!list.byId || !list.byId[id]) next.delete(id);
        }
        if (sameIds(next, remembered)) return;
        const ids = [...next];
        writeRememberedUnread(ids);
        setRemembered(ids);
      }, [list, statuses, remembered]);

      useEffect(() => {
        if (!list || list.phase !== 'ready') return;
        const ids = pinned.filter(id => list.byId && list.byId[id] && list.byId[id].blank !== true);
        if (sameIds(new Set(ids), pinnedSet)) return;
        writeRememberedPinned(ids);
        setPinned(ids);
      }, [list, pinned, pinnedSet]);

      const togglePin = useCallback((id) => {
        setPinned(current => {
          const next = current.includes(id) ? current.filter(item => item !== id) : [...current, id];
          writeRememberedPinned(next);
          return next;
        });
      }, []);

      const rows = useMemo(() => {
        if (!list || !Array.isArray(list.ids)) return [];
        const visible = [];
        for (const id of list.ids) {
          const summary = list.byId ? list.byId[id] : undefined;
          if (!summary || summary.blank === true || summary.origin === 'subagent') continue;
          const status = statuses && typeof statuses.get === 'function' ? statuses.get(id) : undefined;
          const running = status && status.running !== undefined
            ? status.running === true
            : summary.running === true;
          // Activity can also live in a child session while this one's own turn
          // is over: the official sidebar spins the parent row for that case.
          const childRunning = runningChildCount(list, id, statuses) > 0;
          const pending = status ? status.pendingInteraction : undefined;
          // A stop outside the main view leaves `completionUnread` set until the
          // session is opened; without this row a finished run just vanishes from
          // the dock. The official sidebar shows the same fact as「已完成」.
          const done = status ? status.completionUnread === true : false;
          // The same fact, read from the dock's own reminder cache, so a page
          // reload cannot erase it. Never for a session that is open right now:
          // looking at it is what marks it read.
          const rememberedHere = !done && !inMainView(summary) && rememberedUnread.has(id);
          const isPinned = pinnedSet.has(id);
          if (!running && !childRunning && !pending && !done && !rememberedHere && !isPinned) continue;
          // `live` mirrors the branch that actually won, so a "still working
          // for you" row and the header pulse can never disagree.
          let state;
          let live = true;
          if (pending) state = pendingLabel(pending.kind, t);
          else if (running) state = { text: t('running'), tone: 'live' };
          else if (childRunning) state = { text: t('subagent'), tone: 'live' };
          else if (done || rememberedHere) {
            state = { text: t('done'), tone: 'done' };
            live = false;
          } else {
            state = { text: t('pinned'), tone: 'muted' };
            live = false;
          }
          visible.push({
            id,
            title: summary.displayTitle || id,
            updatedAt: summary.updatedAt || 0,
            live,
            pinned: isPinned,
            state,
          });
        }
        visible.sort((left, right) => right.updatedAt - left.updatedAt);
        return visible;
      }, [list, statuses, t, rememberedUnread, pinnedSet]);

      const empty = rows.length === 0;
      // The header dot reports activity, not occupancy: as long as one row is
      // still running or waiting it pulses; once every row is only a finished-
      // but-unread reminder it settles to the quiet success dot.
      const active = rows.some(row => row.live);

      // The rail has no room for a list; it shows the count so collapsing the
      // sidebar hides the rows, not the fact that something is running.
      if (wide === false) {
        const railLabel = empty ? t('empty') : t('title') + ' · ' + rows.length;
        return h(React.Fragment, null,
          h('style', { dangerouslySetInnerHTML: { __html: CSS } }),
          h('div', {
            className: empty ? 'rsf-rail rsf-idle' : 'rsf-rail',
            role: 'status',
            title: railLabel,
            'aria-label': railLabel,
          },
            h('span', {
              className: empty ? 'rsf-pulse rsf-idle' : active ? 'rsf-pulse' : 'rsf-pulse rsf-settled',
              'aria-hidden': true,
            }),
            empty ? null : h('span', { className: 'rsf-rail-count' }, String(rows.length)),
          ),
        );
      }

      return h(React.Fragment, null,
        h('style', { dangerouslySetInnerHTML: { __html: CSS } }),
        h('section', {
          className: empty ? 'rsf-dock rsf-empty' : 'rsf-dock',
          role: 'region',
          'aria-label': t('title'),
          // Promotes the footer row to a column so this block stacks above the
          // official footer entries instead of squeezing them out of the row.
          ref: seatRef,
        },
          h('header', { className: 'rsf-head' },
            h('span', {
              className: empty ? 'rsf-pulse rsf-idle' : active ? 'rsf-pulse' : 'rsf-pulse rsf-settled',
              'aria-hidden': true,
            }),
            h('span', { className: 'rsf-title' }, empty ? t('empty') : t('title')),
            empty ? null : h('span', { className: 'rsf-count' }, String(rows.length)),
          ),
          empty ? null : h('ul', { className: 'rsf-list' },
            rows.map(row => h('li', { key: row.id, className: 'rsf-item' },
              h('button', {
                type: 'button',
                className: 'rsf-row',
                title: t('openHint') + ' — ' + row.title,
                onClick: () => { if (openSession) openSession(row.id); },
              },
                h('span', { className: 'rsf-row-title' }, row.title),
                h('span', { className: 'rsf-row-state rsf-' + row.state.tone }, row.state.text),
              ),
              h('button', {
                type: 'button',
                className: 'rsf-pin',
                'aria-pressed': row.pinned ? 'true' : 'false',
                'aria-label': (row.pinned ? t('unpin') : t('pin')) + ' — ' + row.title,
                title: (row.pinned ? t('unpin') : t('pin')) + ' — ' + row.title,
                onClick: (e) => {
                  if (e && typeof e.preventDefault === 'function') e.preventDefault();
                  if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
                  togglePin(row.id);
                },
              }, h(PinIcon)),
            )),
          ),
        ),
      );
    }

    return {
      inject: ['slots'],
      /**
       * Register the dock into the sidebar foot action slot and its locale copy.
       * @param ctx - Client Cordis context.
       */
      apply(ctx) {
        const locale = ctx.get('locale');
        if (locale && typeof locale.register === 'function') {
          ctx.effect(() => locale.register(NS, DICTS), 'running-sessions-float: dictionaries');
        }
        ctx.slots.inject('sidebar.footer.action', () => ctx.slots.register({
          name: 'sidebar.footer.action',
          id: 'running-sessions-float',
          // Negative order puts the dock above every official footer action
          // (they all keep the default 0), i.e. at the top of the slot content.
          order: -10,
          label: () => {
            if (locale && typeof locale.bind === 'function') {
              const bound = locale.bind(NS);
              if (typeof bound === 'function') return bound('title');
            }
            return DICTS[FALLBACK].title;
          },
          inject: () => ({
            locale,
            openSession: sessionId => {
              // Resolve the navigation service at click time, not at apply time.
              // `uiWorkspace` is provided by the workspace plugin very late in the
              // boot order (it needs connection, session controller, layout and the
              // renderer), so the one lookup at apply time is usually `undefined` —
              // every row would then be silently dead. `ctx.get` is an optional
              // lookup the sandbox facade allows, and it throws only after the
              // provider unloads; catch that so a dead service cannot break render.
              let uiWorkspace;
              try {
                uiWorkspace = ctx.get('uiWorkspace');
              } catch {
                uiWorkspace = undefined;
              }
              if (uiWorkspace && typeof uiWorkspace.openSession === 'function') {
                uiWorkspace.openSession(sessionId);
              }
            },
          }),
        }, RunningSessionsDock));
      },
    };
  },
});
