import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent,
  type RefObject,
} from 'react';
import {
  PANE_TYPES,
  bothTrees,
  findNode,
  isPaneType,
  leafKey,
  setWeights,
  treeIn,
  type PaneLeaf,
  type PaneTree,
  type PaneType,
} from './paneLayout';
import type { PromptShowState } from '../ipc/prompt';
import { useVitalsOptions } from '../stores/config/vitalsOptionsStore';
import { panelVitals } from './vitalsView';
import { AffectsPane } from './affects/AffectsPane';
import { ChatPane } from './chat/ChatPane';
import { GroupPane } from './group/GroupPane';
import { HistoryPane } from './history/HistoryPane';
import { StatsPane } from './stats/StatsPane';
import { ImmPane } from './imm/ImmPane';
import { LuaPane } from './lua/LuaPane';
import { MapPane } from './map/MapPane';
import { PaneLeafContext } from './paneActions';
import {
  dragSizes,
  layoutPanes,
  paneMinH,
  unfolded,
  weightsAfterDrag,
  type HandleBox,
} from './paneGeometry';
import { getPanelLayout, setTree, usePanelLayout } from './panelLayoutStore';
import { PaneTextSizeContext, paneTextSize } from './paneTextSize';
import { WritingPane } from '../writing/WritingPane';
import { arrangeView, useArranging } from './arrange/arrange';
import { ArrangeTile } from './arrange/ArrangeTile';
import { paneLabel } from './paneTypes';
import { chatFilterIn, chatFilterLabel, chatLeaves } from './chat/chatFilter';
import { usePaneMins } from './usePaneMins';
import { VitalsFooter } from './VitalsFooter';
import { useVitalsMenu } from './useVitalsMenu';
import type { TextColors } from './VitalsText';

// The panel: the active profile's pane tree from the title band down,
// then the vitals pinned at the bottom. SidebarPanes draws the sidebar's
// tree the same way under the session list, with no vitals. While your
// prompt shows pinned above the command line and Hide vitals while your
// prompt is pinned is on, the vitals go and the panes take their room
// (see panelVitals), all but your opponent's row in a fight. With Show
// your vitals in on Status line the footer goes and the panes reach the
// window's foot. The lines between panes are handles you drag to share
// the space. The shell owns the panel's column, its left edge drag, and
// its label.
//
// Every pane renders as a flat, absolutely placed sibling keyed by its
// leafKey: its paneKey for a pane the tree holds once, with the leaf id
// added for a Chat pane, which the tree can hold up to four times.
// Moving a pane in arrange mode, its preview while you drag, or closing
// a pane only moves boxes, so the map canvas and each pane's scroll
// position survive every tree edit. While you arrange, each pane wears
// a tile (arrange/ArrangeTile.tsx) and the lines between them rest.
//
// Every pane draws at your panel size. The main window writes it on the
// root as --panel-text-px for panel.css, and the panel hands it to
// every pane, which sizes its rows from it (paneTextSize.ts), and to
// the geometry, which sizes every minimum from it.
//
// No pane drops below the height it reads at while the panel has room
// (paneMinH, raised for Affects and Group to hold your tracked
// affects, anything harmful, and every member). On a panel too short
// for every pane, the lightest ones come up short and scroll inside
// their box, header and all for the map, whose drawing has no list of
// its own to scroll.

// A right click anywhere on the footer, whatever its style, opens the
// vitals menu (VitalsMenu.tsx). The footer has no header, so it takes
// no more button.
const FOOTER = '.panel-vitals, .panel-vitals-text';

// Arrow keys move a focused handle this far, Shift for bigger steps.
const KEY_STEP = 8;
const KEY_STEP_BIG = 32;

const PANES: Record<PaneType, () => React.ReactNode> = {
  map: () => <MapPane />,
  affects: () => <AffectsPane />,
  group: () => <GroupPane />,
  stats: () => <StatsPane />,
  history: () => <HistoryPane />,
  chat: () => <ChatPane />,
  imm: () => <ImmPane />,
  writing: () => <WritingPane />,
};

// Built-in panes in type order, then Lua panes, each by leafKey within
// its rank. Not tree order, so no edit ever reorders the DOM.
function domRank(leaf: PaneLeaf): number {
  return isPaneType(leaf.pane) ? PANE_TYPES.indexOf(leaf.pane) : PANE_TYPES.length;
}

function domOrder(a: PaneLeaf, b: PaneLeaf): number {
  const ka = leafKey(a);
  const kb = leafKey(b);
  return domRank(a) - domRank(b) || (ka < kb ? -1 : ka > kb ? 1 : 0);
}

/** `promptShow` is where your prompt shows, from usePromptShow, which
 *  decides with Hide vitals while your prompt is pinned whether the
 *  vitals draw. `textSize` is your panel size in px, which every pane
 *  draws at, the terminal size when the panel follows it. `textColors`
 *  are the terminal settings the Text style of the vitals draws with. */
export function PanelHost({
  promptShow,
  textSize: size,
  textColors,
}: {
  promptShow: PromptShowState | null;
  textSize?: number | undefined;
  textColors?: TextColors;
}) {
  const textSize = paneTextSize(size);
  const footer = panelVitals(promptShow, useVitalsOptions());
  const vitalsMenu = useVitalsMenu();

  const arranging = useArranging() !== null;
  return (
    <PaneTextSizeContext.Provider value={textSize}>
      <div
        className={`panel-host${arranging ? ' is-arranging' : ''}`}
        onContextMenu={(e) => {
          if (e.target instanceof Element && e.target.closest(FOOTER)) vitalsMenu.open(e);
        }}
      >
        <PaneArea which="panel" textSize={textSize} />
        {footer && <VitalsFooter opponentOnly={footer === 'opponent'} textColors={textColors} />}
        {vitalsMenu.menu}
      </div>
    </PaneTextSizeContext.Provider>
  );
}

/** The sidebar's panes, under the session list or at the top of the
 *  sidebar with one session. While it holds none, `hint` says how to
 *  put one there. */
export function SidebarPanes({
  textSize: size,
  hint,
}: {
  textSize?: number | undefined;
  hint: boolean;
}) {
  const textSize = paneTextSize(size);
  return (
    <PaneTextSizeContext.Provider value={textSize}>
      <div className="panel-host sidebar-panes">
        <PaneArea which="sidebar" textSize={textSize} hint={hint} />
      </div>
    </PaneTextSizeContext.Provider>
  );
}

/** One tree's panes, each placed in its box, with the lines between
 *  them to drag. */
function PaneArea({
  which,
  textSize,
  hint = false,
}: {
  which: PaneTree;
  textSize: number;
  hint?: boolean;
}) {
  // While you arrange, the panes show the draft, or where a drag would
  // land, and each one wears a tile.
  const live = usePanelLayout();
  const arranging = useArranging();
  const view = arranging ? arrangeView(arranging) : null;
  const layout = view ? view.layout : live;
  const areaRef = useRef<HTMLDivElement | null>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });

  useLayoutEffect(() => {
    const el = areaRef.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      setBox((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useMoreBelow(areaRef);

  // A folded pane opens while you arrange, so every tile is easy to
  // pick up.
  const tree = layout ? treeIn(layout, which) : null;
  const arrangingNow = view !== null;
  const root = useMemo(() => (tree && arrangingNow ? unfolded(tree) : tree), [tree, arrangingNow]);
  const all = layout ? bothTrees(layout) : null;
  const mins = usePaneMins(root, box.w, textSize);
  const geometry = useMemo(
    () => (root ? layoutPanes(root, box.w, box.h, mins, textSize) : null),
    [root, box.w, box.h, mins, textSize],
  );
  const leaves = geometry ? [...geometry.leaves].sort((a, b) => domOrder(a.leaf, b.leaf)) : [];
  // With two or more Chat panes, each one's label names its filter, as
  // Chat, Tell, so a screen reader tells them apart.
  const chatsNamed = chatLeaves(all).length > 1;
  const sectionLabel = (leaf: PaneLeaf) =>
    chatsNamed && leaf.pane === 'chat'
      ? `${paneLabel(leaf)}, ${chatFilterLabel(chatFilterIn(all, leaf))}`
      : paneLabel(leaf);

  return (
    <div ref={areaRef} className="panel-panes" data-tree={which}>
      {leaves.map(({ leaf, rect }) => (
        <section
          key={leafKey(leaf)}
          className={`pane pane-${leaf.pane}${view ? ' is-arranging' : ''}${leaf.folded ? ' is-folded' : ''}${leaf.props.glow === 'on' ? ' is-glow' : ''}${leaf.props.scan === 'on' ? ' is-scan' : ''}`}
          data-leaf={leaf.id}
          aria-label={sectionLabel(leaf)}
          style={{
            left: rect.x,
            top: rect.y,
            width: rect.w,
            height: rect.h,
            overflowY: rect.h < paneMinH(leaf.pane, textSize) ? 'auto' : undefined,
          }}
        >
          <PaneLeafContext.Provider value={leaf}>
            {isPaneType(leaf.pane) ? PANES[leaf.pane]() : <LuaPane />}
          </PaneLeafContext.Provider>
          {view && (
            <ArrangeTile leaf={leaf} label={sectionLabel(leaf)} slot={view.slot === leaf.id} />
          )}
        </section>
      ))}
      {!view &&
        geometry?.handles.map((h) => (
          <PaneHandle key={`${h.parentId}:${h.index}`} handle={h} which={which} />
        ))}
      {view && root && root.children.length === 0 && (
        <p className="pane-empty arrange-drop-here">
          {which === 'panel'
            ? 'Drop a pane here to show it in the panel.'
            : 'Drop a pane here to keep it beside your sessions.'}
        </p>
      )}
      {!view && which === 'panel' && root && root.children.length === 0 && (
        <p className="pane-empty panel-empty">
          Arrange panes to show the map, your affects, your group, your stats, your health history,
          or chat.
        </p>
      )}
      {!view && which === 'sidebar' && hint && root && root.children.length === 0 && (
        <p className="pane-empty panel-empty sidebar-hint">
          Arrange panes to keep one here, beside your sessions.
        </p>
      )}
    </div>
  );
}

/** Mark every pane body that has rows below its bottom edge with
 *  `data-more="below"`, which panel.css fades so you can tell the list
 *  goes on. Scrolling to the end, a taller pane, or fewer rows clear
 *  it. Pane bodies come and go with the tree, so this watches the
 *  pane area for them. */
function useMoreBelow(areaRef: RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const area = areaRef.current;
    if (!area) return;
    const check = (body: HTMLElement) => {
      const more = body.scrollHeight - body.scrollTop - body.clientHeight > 1;
      if (more === (body.dataset.more === 'below')) return;
      if (more) body.dataset.more = 'below';
      else delete body.dataset.more;
    };
    // The body resizes with its pane, and its children with its rows.
    const watched = new WeakSet<Element>();
    const resize = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const body = entry.target.closest('.pane-body');
        if (body instanceof HTMLElement) check(body);
      }
    });
    const scan = () => {
      for (const body of area.querySelectorAll<HTMLElement>('.pane-body')) {
        for (const el of [body, ...Array.from(body.children)]) {
          if (watched.has(el)) continue;
          watched.add(el);
          resize.observe(el);
        }
        check(body);
      }
    };
    const mutations = new MutationObserver(scan);
    mutations.observe(area, { childList: true, subtree: true });
    // Scroll does not bubble, so listen on the way down.
    const onScroll = (e: Event) => {
      const t = e.target;
      if (t instanceof HTMLElement && t.classList.contains('pane-body')) check(t);
    };
    area.addEventListener('scroll', onScroll, true);
    scan();
    return () => {
      resize.disconnect();
      mutations.disconnect();
      area.removeEventListener('scroll', onScroll, true);
    };
  }, [areaRef]);
}

/** The line between two sibling panes. Drag it, or focus it and use
 *  the arrow keys. Neither neighbour goes below its minimum. */
function PaneHandle({ handle, which }: { handle: HandleBox; which: PaneTree }) {
  const drag = useRef<{ start: number; sizes: number[] } | null>(null);
  const vertical = handle.dir === 'column';
  const { rect, index, mins } = handle;
  const resize = (sizes: number[], delta: number) =>
    dragSizes(sizes, index, delta, mins[index], mins[index + 1]);

  const apply = (sizes: number[]) => {
    const layout = getPanelLayout();
    if (!layout) return;
    const tree = treeIn(layout, which);
    const parent = findNode(tree, handle.parentId);
    if (!parent) return;
    setTree(which, setWeights(tree, handle.parentId, weightsAfterDrag(parent, sizes)));
  };

  const coord = (e: PointerEvent) => (vertical ? e.clientY : e.clientX);
  // The body carries the resize cursor for the whole drag, so it holds
  // when the pointer runs ahead of the 1 px line.
  const endDrag = () => {
    if (!drag.current) return;
    drag.current = null;
    document.body.style.cursor = '';
  };

  return (
    <div
      role="separator"
      aria-orientation={vertical ? 'horizontal' : 'vertical'}
      aria-label={vertical ? 'Resize the panes above and below' : 'Resize the panes on each side'}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(
        (handle.sizes[handle.index] /
          Math.max(1, handle.sizes[handle.index] + handle.sizes[handle.index + 1])) *
          100,
      )}
      tabIndex={handle.inert ? -1 : 0}
      aria-disabled={handle.inert}
      className={`pane-handle ${vertical ? 'pane-handle-h' : 'pane-handle-v'}${handle.inert ? ' is-inert' : ''}`}
      style={{ left: rect.x, top: rect.y, width: rect.w, height: rect.h }}
      onPointerDown={(e) => {
        if (e.button !== 0 || handle.inert) return;
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { start: coord(e), sizes: handle.sizes };
        document.body.style.cursor = vertical ? 'row-resize' : 'col-resize';
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d) return;
        apply(resize(d.sizes, coord(e) - d.start));
      }}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onKeyDown={(e) => {
        if (handle.inert) return;
        const step = e.shiftKey ? KEY_STEP_BIG : KEY_STEP;
        const back = vertical ? 'ArrowUp' : 'ArrowLeft';
        const fwd = vertical ? 'ArrowDown' : 'ArrowRight';
        if (e.key !== back && e.key !== fwd) return;
        e.preventDefault();
        apply(resize(handle.sizes, e.key === fwd ? step : -step));
      }}
    />
  );
}
