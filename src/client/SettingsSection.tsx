import { useCallback, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { parseRgba } from './rail/colors.js';
import { bubblesOf, frostedGlassOf, type FoldIntensity } from './fold-intensity.js';
import { deliverableOpenModeOf, type DeliverableOpenMode } from './open-file.js';
import { settingsCopyFor, type SettingsCopy, type SettingsCopyKey } from './settings-copy.js';
import { CONVENTIONAL_SKILL_ROOTS, detectGenerativeMcpappsSkill, shortestInstallCommand, type SkillStatusProbe, type SkillStatusSnapshot } from './skill-status.js';
import { GuidePanel, GuideRestartButton, guideSteps, isGuideSkipped } from './guide.tsx';
import { TIDY_DISPLAY_GUIDE_STEPS } from './guide-steps.ts';
import css from './SettingsSection.module.css';
import { mountStarRow } from './star-row-copy.js'
import { renderTimingSnapshot } from './segments/render-timing.js'
import { t } from './locales.js'

export interface ReaderPrefsSnapshot {
  deliverableOpenMode?: DeliverableOpenMode;
  frostedGlass?: boolean;
  bubbles?: boolean;
  segmentCards?: boolean;
  cardCollapseDefault?: boolean;
  renderMode?: 'native' | 'delegate';
  pinReasoningBottom?: boolean;
  foldIntensity?: FoldIntensity;
  autoFold?: boolean;
  processOnly?: boolean;
  railEnabled?: boolean;
  railSide?: 'left' | 'right';
  railStyle?: 'bar' | 'dot';
  railRing?: boolean;
  hideOfficialNav?: boolean;
  renderDockEnabled?: boolean;
  renderTimingProbe?: boolean;
  railColor?: string;
  railColorCustom?: string;
  railColorLight?: string;
  railAccent?: string;
  railAccentCustom?: string;
  railAccentLight?: string;
}

export interface OpenPrefs {
  getSnapshot: () => ReaderPrefsSnapshot;
  subscribe: (fn: () => void) => () => void;
  actions: {
    setDeliverableOpenMode: (value: DeliverableOpenMode) => void;
    setFrostedGlass: (value: boolean) => void;
    setBubbles?: (value: boolean) => void;
    setSegmentCards?: (value: boolean) => void;
    setCardCollapseDefault?: (value: boolean) => void;
    setRenderMode?: (value: 'native' | 'delegate') => void;
    setPinReasoningBottom?: (value: boolean) => void;
    setFoldIntensity?: (value: FoldIntensity) => void;
    setAutoFold?: (value: boolean) => void;
    setRailEnabled?: (value: boolean) => void;
    setRailSide?: (value: 'left' | 'right') => void;
    setRailStyle?: (value: 'bar' | 'dot') => void;
    setRailRing?: (value: boolean) => void;
    setHideOfficialNav?: (value: boolean) => void;
    setRenderDockEnabled?: (value: boolean) => void;
    setRenderTimingProbe?: (value: boolean) => void;
    setRailColor?: (value: string) => void;
    setRailColorCustom?: (value: string) => void;
    setRailColorLight?: (value: string) => void;
    setRailAccent?: (value: string) => void;
    setRailAccentCustom?: (value: string) => void;
    setRailAccentLight?: (value: string) => void;
  };
}

export interface BetterDisplaySettingsInjected {
  prefs: OpenPrefs;
  copy?: SettingsCopy;
  languageTag?: string;
  checkSkill: SkillStatusProbe;
}

type SettingsProps = BetterDisplaySettingsInjected & {
  /** Official settings.section owner share; unused here. */
  close?: () => void;
  t?: (key: SettingsCopyKey) => string;
};

/** 引导的 localStorage 标记命名空间（插件 entry id）。 */
const GUIDE_NS = 'tidy-display';

function text(props: SettingsProps, copy: SettingsCopy, key: keyof SettingsCopy): string {
  if (typeof props.t === 'function') {
    try {
      const value = props.t(key);
      if (typeof value === 'string' && value.length > 0 && value !== key) return value;
    } catch {
      // Fall through to the bundled dictionaries.
    }
  }
  return copy[key];
}

function Chip({ on, swatch, onClick, children }: { on: boolean; swatch?: string; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" aria-pressed={on} className={css.button}
      style={on ? { outline: '2px solid var(--dsw-alias-state-business-primary)', outlineOffset: 0 } : undefined}
      onClick={onClick}>
      {swatch !== undefined && (
        <span style={{ display: 'inline-block', width: 10, height: 10, borderRadius: 5, background: swatch, marginRight: 6, verticalAlign: 'middle', border: '1px solid rgba(128,128,128,.4)' }} />
      )}
      {children}
    </button>
  );
}

function rgbaToHex(value: string): string {
  const rgba = parseRgba(value);
  if (rgba === null) return '#3b82f6';
  return '#' + rgba.slice(0, 3).map((v) => v.toString(16).padStart(2, '0')).join('');
}

const cssColor = (rgb: readonly number[], a: number): string =>
  a >= 1
    ? '#' + rgb.slice(0, 3).map((n) => Math.round(n).toString(16).padStart(2, '0')).join('')
    : 'rgba(' + Math.round(rgb[0]) + ', ' + Math.round(rgb[1]) + ', ' + Math.round(rgb[2]) + ', ' + (Math.round(a * 1000) / 1000) + ')';

/**
 * 调色盘（同 tidychat 75743fd 的设计）：自动 / 自定义二选一。
 * 自定义 = 原生取色器（无极调色）+ HEX/RGB 文本 + 透明度滑杆，实时色块预览。
 */
function RailColorPicker(props: {
  title: string;
  mode: string;
  custom: string;
  autoLabel: string;
  customLabel: string;
  setMode: (value: string) => void;
  setCustom: (value: string) => void;
}) {
  const customOn = props.mode === 'custom';
  const parsed = parseRgba(props.custom);
  const rgb: number[] = parsed === null ? [59, 130, 246] : [parsed[0], parsed[1], parsed[2]];
  const alpha = parsed === null ? 1 : parsed[3];
  const swatch = parsed !== null ? cssColor(rgb, alpha) : 'linear-gradient(135deg, #f87171, #60a5fa, #4ade80)';
  const inputStyle = { flex: 1, minWidth: 0, textAlign: 'left' as const, color: 'var(--dsw-alias-label-primary, inherit)' };
  return (
    <div className={css.rowText}>
      <div className={css.title}>{props.title}</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
        <Chip on={!customOn} onClick={() => props.setMode('auto')}>{props.autoLabel}</Chip>
        <Chip on={customOn} swatch={swatch} onClick={() => props.setMode('custom')}>{props.customLabel}</Chip>
      </div>
      {customOn && (
        <div style={{ display: 'flex', gap: 6, marginTop: 6, alignItems: 'center' }}>
          <input type="color" value={rgbaToHex(props.custom)} aria-label={props.title}
            style={{ width: 34, height: 26, border: 'none', background: 'none', padding: 0, cursor: 'pointer' }}
            onChange={(event) => {
              const p = parseRgba(event.target.value);
              if (p !== null) props.setCustom(cssColor([p[0], p[1], p[2]], alpha));
            }} />
          <input type="text" className={css.button} value={props.custom} placeholder="#3b82f6 / rgb(59,130,246)" spellCheck={false}
            style={inputStyle}
            onChange={(event) => props.setCustom(event.target.value)} />
          <input type="range" min={0} max={100} step={1} value={Math.round(alpha * 100)} aria-label={props.title + ' 透明度'}
            style={{ width: 90, accentColor: 'var(--dsw-alias-state-business-primary, #3b82f6)' }}
            onChange={(event) => props.setCustom(cssColor(rgb, Number(event.target.value) / 100))} />
          <span className={css.desc} style={{ minWidth: 34, textAlign: 'right' }}>{Math.round(alpha * 100)}%</span>
        </div>
      )}
    </div>
  );
}

export function SettingsSection(props: SettingsProps) {
  const copy = props.copy ?? settingsCopyFor(props.languageTag);
  const snap = useSyncExternalStore(
    props.prefs.subscribe,
    () => props.prefs.getSnapshot() ?? ({} as ReaderPrefsSnapshot),
    () => ({} as ReaderPrefsSnapshot),
  );
  const mode = deliverableOpenModeOf(snap.deliverableOpenMode);
  const glass = frostedGlassOf(snap);
  const bubbles = bubblesOf(snap);
  const pinBottom = snap.pinReasoningBottom === true;
  const autoFold = snap.autoFold !== false && snap.foldIntensity !== 0;
  const railOn = snap.railEnabled !== false;
  const railSide = snap.railSide === 'right' ? 'right' : 'left';
  const railStyle = snap.railStyle === 'dot' ? 'dot' : 'bar';
  const railRing = snap.railRing === true;
  const takeover = snap.hideOfficialNav !== false;
  const dockOn = snap.renderDockEnabled !== false;
  const probe = snap.renderTimingProbe === true;
  // The diagnostics line is a snapshot, not a subscription: poll only while the
  // probe is on (off → one string, zero timers).
  const [timing, setTiming] = useState(() => renderTimingSnapshot());
  useEffect(() => {
    if (!probe) return;
    setTiming(renderTimingSnapshot());
    const timer = setInterval(() => { setTiming(renderTimingSnapshot()); }, 1000);
    return () => { clearInterval(timer); };
  }, [probe]);
  const ms = (value: number) => (value < 10 ? value.toFixed(1) : String(Math.round(value))) + ' ms';
  const metricsText = t('timing.metrics', {
    n: timing.count,
    p50: ms(timing.p50),
    p95: ms(timing.p95),
    max: ms(timing.maxMs),
  });
  const segmentCards = snap.segmentCards !== false;
  const cardCollapse = snap.cardCollapseDefault !== false;
  const renderMode: 'native' | 'delegate' = snap.renderMode === 'delegate' ? 'delegate' : 'native';
  const setMode = (value: DeliverableOpenMode) => {
    props.prefs.actions.setDeliverableOpenMode(value);
  };
  const on = mode === 'sidebar';
  const [skill, setSkill] = useState<SkillStatusSnapshot | undefined>();
  const [checking, setChecking] = useState(false);
  // 首次使用引导：初值懒读 localStorage 标记（跳过后再进来不再弹）。
  const [guideOpen, setGuideOpen] = useState(() => !isGuideSkipped(GUIDE_NS));
  // 共存检测(一次性):window.__DSH_BOOT__.entries 含已加载插件 id
  // (genui asset-loader 自身即依赖该表)。协议教学统一后建议禁用原插件。
  const coinstalled = useState(() => {
    try {
      const entries = (window as unknown as { __DSH_BOOT__?: { entries?: ReadonlyArray<{ id?: string }> } }).__DSH_BOOT__?.entries;
      const ids = (entries ?? []).map(e => e.id ?? '').join(' ');
      return {
        rawHtmlV2: /raw-html/i.test(ids),
        genui: /dsh-genui/i.test(ids),
      };
    } catch {
      return { rawHtmlV2: false, genui: false };
    }
  })[0];

  const recheck = useCallback(async () => {
    setChecking(true);
    try {
      setSkill(await detectGenerativeMcpappsSkill(props.checkSkill));
    } catch {
      setSkill({
        name: 'generative-mcpapps',
        installed: false,
        via: null,
        roots: [],
        hostReached: false,
      });
    } finally {
      setChecking(false);
    }
  }, [props.checkSkill]);

  useEffect(() => { void recheck(); }, [recheck]);

  return (
    <div className={css.section} data-tidy-display-settings>
      {/* 引导重启入口放在设置面上方：贴士也渲染在同一位置，跳过之后一眼就能重开。 */}
      <div className={css.actions} data-tidy-display-guide-restart>
        <GuideRestartButton ns={GUIDE_NS} onOpen={() => { setGuideOpen(true); }} />
      </div>
      {guideOpen && (
        <GuidePanel
          ns={GUIDE_NS}
          steps={guideSteps(TIDY_DISPLAY_GUIDE_STEPS)}
          onClose={() => { setGuideOpen(false); }}
        />
      )}

      <div className={css.row}>
        <div className={css.rowText}>
          <div className={css.title}>{text(props, copy, 'openTitle')}</div>
          <div className={css.desc}>{text(props, copy, 'openDescription')}</div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          className={css.switch}
          data-on={on || undefined}
          data-tidy-display-open-mode={mode}
          onClick={() => { setMode(on ? 'external' : 'sidebar'); }}
        />
      </div>

      <div className={css.row}>
        <div className={css.rowText}>
          <div className={css.title}>{text(props, copy, 'glassTitle')}</div>
          <div className={css.desc}>{text(props, copy, 'glassDescription')}</div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={glass}
          className={css.switch}
          data-on={glass || undefined}
          data-tidy-display-glass={glass ? 'on' : 'off'}
          onClick={() => { props.prefs.actions.setFrostedGlass(!glass); }}
        />
      </div>

      <div className={css.row}>
        <div className={css.rowText}>
          <div className={css.title}>{text(props, copy, 'bubbleTitle')}</div>
          <div className={css.desc}>{text(props, copy, 'bubbleDescription')}</div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={bubbles}
          className={css.switch}
          data-on={bubbles || undefined}
          data-tidy-display-bubbles={bubbles ? 'on' : 'off'}
          onClick={() => { props.prefs.actions.setBubbles?.(!bubbles); }}
        />
      </div>

      <div className={css.row}>
        <div className={css.rowText}>
          <div className={css.title}>{text(props, copy, 'segmentTitle')}</div>
          <div className={css.desc}>{text(props, copy, 'segmentDescription')}</div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={segmentCards}
          className={css.switch}
          data-on={segmentCards || undefined}
          data-tidy-display-segment-cards={segmentCards ? 'on' : 'off'}
          onClick={() => { props.prefs.actions.setSegmentCards?.(!segmentCards); }}
        />
      </div>

      <div className={css.row} data-tidy-display-segment-dependency={segmentCards ? undefined : 'off'}>
        <div className={css.rowText}>
          <div className={css.title}>{text(props, copy, 'segmentCollapseTitle')}</div>
          <div className={css.desc}>{text(props, copy, 'segmentCollapseDescription')}</div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={cardCollapse}
          className={css.switch}
          data-on={cardCollapse || undefined}
          data-tidy-display-card-collapse={cardCollapse ? 'on' : 'off'}
          onClick={() => { props.prefs.actions.setCardCollapseDefault?.(!cardCollapse); }}
        />
      </div>

      <div className={css.row} data-tidy-display-segment-dependency={segmentCards ? undefined : 'off'}>
        <div className={css.rowText}>
          <div className={css.title}>{text(props, copy, 'renderModeTitle')}</div>
          <div className={css.desc}>{text(props, copy, 'renderModeDescription')}</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
            <Chip
              on={renderMode === 'native'}
              onClick={() => { props.prefs.actions.setRenderMode?.('native'); }}
            >{text(props, copy, 'renderModeNative')}</Chip>
            <Chip
              on={renderMode === 'delegate'}
              onClick={() => { props.prefs.actions.setRenderMode?.('delegate'); }}
            >{text(props, copy, 'renderModeDelegate')}</Chip>
          </div>
          {(coinstalled.rawHtmlV2 || coinstalled.genui) && (
            <div className={css.desc} style={{ marginTop: 6 }} data-tidy-display-coexistence-hint>
              {renderMode === 'native'
                ? `检测到 ${[coinstalled.rawHtmlV2 ? 'raw-html-v2' : '', coinstalled.genui ? 'genui' : ''].filter(Boolean).join('、')} 插件:原生分段模式自带两套渲染能力,建议禁用它们(统一协议教学,避免双引擎与全局样式冲突)。`
                : '委托模式依赖 raw-html-v2 已安装并启用。'}
            </div>
          )}
          {renderMode === 'delegate' && !coinstalled.rawHtmlV2 && (
            <div className={css.desc} style={{ marginTop: 6 }}>
              委托模式需要 raw-html-v2 已安装并启用,否则 assistant 节点将回退官方渲染。
            </div>
          )}
        </div>
      </div>

      <div className={css.row}>
        <div className={css.rowText}>
          <div className={css.title}>{text(props, copy, 'pinTitle')}</div>
          <div className={css.desc}>{text(props, copy, 'pinDescription')}</div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={pinBottom}
          className={css.switch}
          data-on={pinBottom || undefined}
          data-tidy-display-pin-bottom={pinBottom ? 'on' : 'off'}
          onClick={() => { props.prefs.actions.setPinReasoningBottom?.(!pinBottom); }}
        />
      </div>

      <div className={css.row}>
        <div className={css.rowText}>
          <div className={css.title}>{text(props, copy, 'foldTitle')}</div>
          <div className={css.desc}>{text(props, copy, 'foldDescription')}</div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={autoFold}
          className={css.switch}
          data-on={autoFold || undefined}
          data-tidy-display-auto-fold={autoFold ? 'on' : 'off'}
          onClick={() => {
            props.prefs.actions.setAutoFold?.(!autoFold);
            props.prefs.actions.setFoldIntensity?.(!autoFold ? 1 : 0);
          }}
        />
      </div>

      <div className={css.row}>
        <div className={css.rowText}>
          <div className={css.title}>{text(props, copy, 'railTitle')}</div>
          <div className={css.desc}>{text(props, copy, 'railDescription')}</div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={railOn}
          className={css.switch}
          data-on={railOn || undefined}
          data-tidy-display-rail={railOn ? 'on' : 'off'}
          onClick={() => { props.prefs.actions.setRailEnabled?.(!railOn); }}
        />
      </div>

      <div className={css.row}>
        <div className={css.rowText}>
          <div className={css.title}>{text(props, copy, 'railSide')}</div>
        </div>
        <div className={css.actions}>
          <button type="button" className={css.button} aria-pressed={railSide === 'left'}
            onClick={() => { props.prefs.actions.setRailSide?.('left'); }}>
            {text(props, copy, 'railSideLeft')}
          </button>
          <button type="button" className={css.button} aria-pressed={railSide === 'right'}
            onClick={() => { props.prefs.actions.setRailSide?.('right'); }}>
            {text(props, copy, 'railSideRight')}
          </button>
        </div>
      </div>

      <div className={css.row}>
        <div className={css.rowText}>
          <div className={css.title}>{text(props, copy, 'railStyle')}</div>
        </div>
        <div className={css.actions}>
          <button type="button" className={css.button} aria-pressed={railStyle === 'bar'}
            onClick={() => { props.prefs.actions.setRailStyle?.('bar'); }}>
            {text(props, copy, 'railStyleBar')}
          </button>
          <button type="button" className={css.button} aria-pressed={railStyle === 'dot'}
            onClick={() => { props.prefs.actions.setRailStyle?.('dot'); }}>
            {text(props, copy, 'railStyleDot')}
          </button>
        </div>
      </div>

      <div className={css.row}>
        <div className={css.rowText}>
          <div className={css.title}>{text(props, copy, 'railRingTitle')}</div>
          <div className={css.desc}>{text(props, copy, 'railRingDescription')}</div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={railRing}
          className={css.switch}
          data-on={railRing || undefined}
          data-tidy-display-rail-ring={railRing ? 'on' : 'off'}
          onClick={() => { props.prefs.actions.setRailRing?.(!railRing); }}
        />
      </div>

      <div className={css.row}>
        <RailColorPicker
          title={text(props, copy, 'colorBarTitle')}
          mode={snap.railColor ?? 'auto'}
          custom={snap.railColorCustom ?? ''}
          autoLabel={text(props, copy, 'colorAuto')}
          customLabel={text(props, copy, 'colorCustom')}
          setMode={(v) => props.prefs.actions.setRailColor?.(v)}
          setCustom={(v) => props.prefs.actions.setRailColorCustom?.(v)}
        />
      </div>

      <div className={css.row}>
        <RailColorPicker
          title={text(props, copy, 'colorAccentTitle')}
          mode={snap.railAccent ?? 'auto'}
          custom={snap.railAccentCustom ?? ''}
          autoLabel={text(props, copy, 'colorAuto')}
          customLabel={text(props, copy, 'colorCustom')}
          setMode={(v) => props.prefs.actions.setRailAccent?.(v)}
          setCustom={(v) => props.prefs.actions.setRailAccentCustom?.(v)}
        />
      </div>

      <div className={css.row}>
        <div className={css.rowText}>
          <div className={css.title}>{text(props, copy, 'takeoverTitle')}</div>
          <div className={css.desc}>{text(props, copy, 'takeoverDescription')}</div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={takeover}
          className={css.switch}
          data-on={takeover || undefined}
          data-tidy-display-takeover={takeover ? 'on' : 'off'}
          onClick={() => { props.prefs.actions.setHideOfficialNav?.(!takeover); }}
        />
      </div>

      <div className={css.row}>
        <div className={css.rowText}>
          <div className={css.title}>{text(props, copy, 'dockTitle')}</div>
          <div className={css.desc}>{text(props, copy, 'dockDescription')}</div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={dockOn}
          className={css.switch}
          data-on={dockOn || undefined}
          data-tidy-display-render-dock={dockOn ? 'on' : 'off'}
          onClick={() => { props.prefs.actions.setRenderDockEnabled?.(!dockOn); }}
        />
      </div>

      <section className={css.block} data-tidy-display-timing={probe ? 'on' : 'off'}>
        <div className={css.title}>{text(props, copy, 'timingTitle')}</div>
        <div className={css.row}>
          <div className={css.rowText}>
            <div className={css.title}>{text(props, copy, 'timingProbe')}</div>
            <div className={css.desc}>{text(props, copy, 'timingProbeHint')}</div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={probe}
            className={css.switch}
            data-on={probe || undefined}
            data-tidy-display-timing-probe={probe ? 'on' : 'off'}
            onClick={() => { props.prefs.actions.setRenderTimingProbe?.(!probe); }}
          />
        </div>
        <div className={css.desc} data-tidy-display-timing-metrics>
          {probe ? metricsText : text(props, copy, 'timingDisabled')}
        </div>
      </section>

      <section className={css.block} data-tidy-display-skill={skill?.installed ? 'installed' : 'missing'}>
        <div className={css.title}>{text(props, copy, 'skillTitle')}</div>
        <div className={css.status}>
          <span className={css.badge} data-ok={skill?.installed || undefined}>
            {skill?.installed ? text(props, copy, 'skillInstalled') : text(props, copy, 'skillMissing')}
          </span>
        </div>
        <p className={css.desc}>{text(props, copy, 'skillPurpose')}</p>
        <p className={css.desc}>{text(props, copy, 'skillPluginNote')}</p>
        {skill && !skill.installed ? (
          <>
            <p className={css.desc}>{skill.hostReached ? text(props, copy, 'skillInstall') : text(props, copy, 'skillUnavailable')}</p>
            <pre className={css.pre}>{shortestInstallCommand()}</pre>
            <ul className={css.roots} data-tidy-display-skill-roots>
              {CONVENTIONAL_SKILL_ROOTS.map(root => (
                <li key={root}>{root}</li>
              ))}
            </ul>
          </>
        ) : null}
        <div className={css.actions}>
          <button type="button" className={css.button} disabled={checking} onClick={() => { void recheck(); }}>
            {checking ? text(props, copy, 'skillChecking') : text(props, copy, 'skillRecheck')}
          </button>
        </div>
      </section>
      <span
        ref={(node) => {
          if (node && !node.firstChild) node.appendChild(mountStarRow());
        }}
      />
    </div>
  );
}
