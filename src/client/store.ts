import { defineStore } from './store-face.js';
import type { EngineStoreHandle } from '@deepseek-ai/dsh-client-store';
import {
  FOLD_INTENSITY_DEFAULT,
  autoFoldFromIntensity,
  processOnlyFromIntensity,
  type FoldIntensity,
} from './fold-intensity.js';
import type { DeliverableOpenMode } from './open-file.js';

export interface ReaderState {
  expanded: Record<string, boolean>;
  motion: boolean;
  /** Derived from foldIntensity; kept so older persisted snapshots still read. */
  autoFold: boolean;
  /** Default stays the system app. `sidebar` is opt-in. */
  deliverableOpenMode: DeliverableOpenMode;
  /**
   * 0 = no auto-fold, 1 = current-main fold-on-next-reasoning (default),
   * 2 = process-summary mode from community PR #14.
   */
  foldIntensity: FoldIntensity;
  /** Translucent frosted chrome. Default off so opaque main chrome stays. */
  frostedGlass: boolean;
  /** Rounded answer bubbles. Default on; off lays answers flat on the page. */
  bubbles: boolean;
  /** 分段分发渲染总开关：特殊段（dsh-ui 围栏 / vcp 卡）渲染为卡片。Default on. */
  segmentCards: boolean;
  /** 不可渲染段默认折叠展示源码。Default on. */
  cardCollapseDefault: boolean;
  /** 阅读视图渲染模式：native = 原生分段；delegate = 委托外部 shadow 渲染器。 */
  renderMode: 'native' | 'delegate';
  /**
   * 折叠态思考卡始终贴底显示最新一行（含流式）；手工上翻 / 选中时让位、不被拉回。
   * Default off so the pre-change reading behavior is unchanged.
   */
  pinReasoningBottom: boolean;
  /** Derived from foldIntensity === 2; kept for older #14 snapshots. */
  processOnly: boolean;
  /** Canvas message rail (ported from dsh-tidychat). */
  railEnabled: boolean;
  railSide: 'left' | 'right';
  railStyle: 'bar' | 'dot';
  /** White sheen beneath current/hover marks. */
  railRing: boolean;
  /**
   * Hide the official TurnNavigator via the takeover attribute. The official
   * rail still mounts even under the reader, so this stays a user-facing
   * switch (default on) — the merge did drop it once and the official rail
   * resurfaced next to ours.
   */
  hideOfficialNav: boolean;
  /**
   * Master switch for the bottom-right render dock (capsule row: render mode /
   * segment cards / collapse / gear). Off hides the whole dock; the settings
   * page can turn it back on. Default on.
   */
  renderDockEnabled: boolean;
  /**
   * Mermaid render timing probe. Diagnostic only: on, it writes User Timing
   * marks and registers a long-task observer for every diagram render.
   * Default off so nobody pays for a measurement they did not ask for.
   */
  renderTimingProbe: boolean;
  /** Rail palette (ported from dsh-tidychat): auto / hue×lightness / custom. */
  railColor: string;
  railColorCustom: string;
  railColorLight: string;
  railAccent: string;
  railAccentCustom: string;
  railAccentLight: string;
}
type ReaderActions = {
  setExpanded: (draft: ReaderState, key: string, value: boolean) => void;
  resetExpanded: (draft: ReaderState) => void;
  setMotion: (draft: ReaderState, value: boolean) => void;
  setAutoFold: (draft: ReaderState, value: boolean) => void;
  setDeliverableOpenMode: (draft: ReaderState, value: DeliverableOpenMode) => void;
  setFoldIntensity: (draft: ReaderState, value: FoldIntensity) => void;
  setFrostedGlass: (draft: ReaderState, value: boolean) => void;
  setBubbles: (draft: ReaderState, value: boolean) => void;
  setSegmentCards: (draft: ReaderState, value: boolean) => void;
  setCardCollapseDefault: (draft: ReaderState, value: boolean) => void;
  setRenderMode: (draft: ReaderState, value: 'native' | 'delegate') => void;
  setPinReasoningBottom: (draft: ReaderState, value: boolean) => void;
  setRailEnabled: (draft: ReaderState, value: boolean) => void;
  setRailSide: (draft: ReaderState, value: 'left' | 'right') => void;
  setRailStyle: (draft: ReaderState, value: 'bar' | 'dot') => void;
  setRailRing: (draft: ReaderState, value: boolean) => void;
  setHideOfficialNav: (draft: ReaderState, value: boolean) => void;
  setRenderTimingProbe: (draft: ReaderState, value: boolean) => void;
  setRailColor: (draft: ReaderState, value: string) => void;
  setRailColorCustom: (draft: ReaderState, value: string) => void;
  setRailColorLight: (draft: ReaderState, value: string) => void;
  setRailAccent: (draft: ReaderState, value: string) => void;
  setRailAccentCustom: (draft: ReaderState, value: string) => void;
  setRailAccentLight: (draft: ReaderState, value: string) => void;
};

function applyFoldIntensity(draft: ReaderState, value: FoldIntensity): void {
  draft.foldIntensity = value;
  draft.autoFold = autoFoldFromIntensity(value);
  draft.processOnly = processOnlyFromIntensity(value);
}

export function createReaderStore(): EngineStoreHandle<ReaderState, ReaderActions> {
  return defineStore({
    init: (): ReaderState => ({
      expanded: {},
      motion: true,
      autoFold: true,
      deliverableOpenMode: 'external',
      foldIntensity: FOLD_INTENSITY_DEFAULT,
      frostedGlass: false,
      bubbles: true,
      segmentCards: true,
      cardCollapseDefault: true,
      renderMode: 'native',
      pinReasoningBottom: false,
      processOnly: false,
      railEnabled: true,
      railSide: 'left',
      railStyle: 'bar',
      // Default on: the sheen is the rail's wallpaper-legibility guarantee
      // (the user-facing requirement was "selectable AND visible").
      railRing: true,
      hideOfficialNav: true,
      renderDockEnabled: true,
      renderTimingProbe: false,
      railColor: 'auto',
      railColorCustom: '',
      railColorLight: 'l3',
      railAccent: 'auto',
      railAccentCustom: '',
      railAccentLight: 'l3',
    }),
    persist: 'dsh.reader.v1',
    actions: {
      setExpanded: (draft, key: string, value: boolean) => { draft.expanded[key] = value; },
      resetExpanded: draft => { draft.expanded = {}; },
      setMotion: (draft, value: boolean) => { draft.motion = value; },
      setAutoFold: (draft, value: boolean) => {
        applyFoldIntensity(draft, value
          ? (draft.foldIntensity === 2 ? 2 : 1)
          : 0);
      },
      setDeliverableOpenMode: (draft, value: DeliverableOpenMode) => { draft.deliverableOpenMode = value; },
      setFoldIntensity: (draft, value: FoldIntensity) => { applyFoldIntensity(draft, value); },
      setFrostedGlass: (draft, value: boolean) => { draft.frostedGlass = value; },
      setBubbles: (draft, value: boolean) => { draft.bubbles = value; },
      setSegmentCards: (draft, value: boolean) => { draft.segmentCards = value; },
      setCardCollapseDefault: (draft, value: boolean) => { draft.cardCollapseDefault = value; },
      setRenderMode: (draft, value: 'native' | 'delegate') => { draft.renderMode = value; },
      setPinReasoningBottom: (draft, value: boolean) => { draft.pinReasoningBottom = value; },
      setRailEnabled: (draft, value: boolean) => { draft.railEnabled = value; },
      setRailSide: (draft, value: 'left' | 'right') => { draft.railSide = value; },
      setRailStyle: (draft, value: 'bar' | 'dot') => { draft.railStyle = value; },
      setRailRing: (draft, value: boolean) => { draft.railRing = value; },
      setHideOfficialNav: (draft, value: boolean) => { draft.hideOfficialNav = value; },
      setRenderDockEnabled: (draft, value: boolean) => { draft.renderDockEnabled = value; },
      setRenderTimingProbe: (draft, value: boolean) => { draft.renderTimingProbe = value; },
      setRailColor: (draft, value: string) => { draft.railColor = value; },
      setRailColorCustom: (draft, value: string) => { draft.railColorCustom = value; },
      setRailColorLight: (draft, value: string) => { draft.railColorLight = value; },
      setRailAccent: (draft, value: string) => { draft.railAccent = value; },
      setRailAccentCustom: (draft, value: string) => { draft.railAccentCustom = value; },
      setRailAccentLight: (draft, value: string) => { draft.railAccentLight = value; },
    },
  }) as unknown as EngineStoreHandle<ReaderState, ReaderActions>;
}
