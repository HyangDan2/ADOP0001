import { Children, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { storageKey } from '../lib/channel';
import { useMediaQuery } from '../lib/useMediaQuery';

/**
 * WO-UAT-01 — the input/output split every tool shares.
 *
 * Desktop: one row, two slots divided by a draggable separator (default 50:50,
 * clamped 20–80, remembered per device). Each slot scrolls independently inside
 * the shared viewport height. Mobile: a single pane with an input/output
 * switch, because two side-by-side panes do not fit a 320px screen.
 *
 * Expects exactly two children in a fixed order: [input pane, output pane].
 */
const SPLIT_KEY = storageKey('adop0001.workspace.split');
const SPLIT_MIN = 20;
const SPLIT_MAX = 80;

function readSplit(): number {
  try {
    const saved = Number(localStorage.getItem(SPLIT_KEY));
    if (Number.isFinite(saved) && saved >= SPLIT_MIN && saved <= SPLIT_MAX) return saved;
  } catch {
    /* storage unavailable */
  }
  return 50;
}

export function WorkspacePanes(props: { children: ReactNode }) {
  const panes = Children.toArray(props.children);
  const desktop = useMediaQuery('(min-width: 1024px)');
  const [mobileTab, setMobileTab] = useState<'input' | 'output'>('input');
  const [split, setSplit] = useState<number>(readSplit);
  const trackRef = useRef<HTMLDivElement>(null);
  const dragState = useRef<{ pointerId: number; startX: number; startSplit: number } | null>(null);

  const commitSplit = (value: number) => {
    const clamped = Math.min(SPLIT_MAX, Math.max(SPLIT_MIN, Math.round(value)));
    setSplit(clamped);
    try {
      localStorage.setItem(SPLIT_KEY, String(clamped));
    } catch {
      /* the split still applies for this tab */
    }
  };

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    dragState.current = { pointerId: event.pointerId, startX: event.clientX, startSplit: split };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragState.current;
    const track = trackRef.current;
    if (!drag || drag.pointerId !== event.pointerId || !track) return;
    const width = track.getBoundingClientRect().width;
    if (width <= 0) return;
    commitSplit(drag.startSplit + ((event.clientX - drag.startX) / width) * 100);
  };
  const onPointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    if (dragState.current?.pointerId === event.pointerId) dragState.current = null;
  };

  if (!desktop) {
    const active = mobileTab === 'input' ? 0 : 1;
    return (
      <div className="panes panes-mobile" data-testid="workspace-panes" data-pane={mobileTab}>
        <div className="seg mobile-pane-switch" role="group" aria-label="入力・出力の切り替え">
          <button
            type="button"
            aria-pressed={mobileTab === 'input'}
            onClick={() => setMobileTab('input')}
            data-testid="mobile-tab-input"
          >
            入力
          </button>
          <button
            type="button"
            aria-pressed={mobileTab === 'output'}
            onClick={() => setMobileTab('output')}
            data-testid="mobile-tab-output"
          >
            出力
          </button>
        </div>
        {/* Both panes stay mounted so a tool's own effects (preview, artifact
            capture) behave exactly as on desktop; only the inactive one is
            hidden. WO-UAT-01 §2. */}
        <div className="panes-mobile-body">
          {panes.map((pane, index) => (
            <div key={index} className="panes-mobile-pane" hidden={index !== active}>
              {pane}
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div
      className="panes panes-split"
      data-testid="workspace-panes"
      ref={trackRef}
      style={{ ['--split-input' as string]: `${split}%` }}
    >
      <div className="pane-slot pane-slot-input">{panes[0]}</div>
      <div
        className="pane-divider"
        role="separator"
        aria-orientation="vertical"
        aria-label="入力と出力の分割"
        title="ドラッグで分割幅を変更"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        data-testid="pane-divider"
      >
        <span className="pane-divider-grip" aria-hidden="true" />
      </div>
      <div className="pane-slot pane-slot-output">{panes[1]}</div>
    </div>
  );
}

export function Segmented<T extends string>(props: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  ariaLabel: string;
}) {
  return (
    <div className="seg" role="group" aria-label={props.ariaLabel}>
      {props.options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={props.value === option.value}
          onClick={() => props.onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function LineEditor(props: {
  value: string;
  onChange: (value: string) => void;
  highlightLines?: number[];
  placeholder?: string;
  readOnly?: boolean;
  ariaLabel?: string;
  onLineFocus?: (line: number) => void;
}) {
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const gutterRef = useRef<HTMLDivElement>(null);
  const lineCount = Math.max(1, props.value.split('\n').length);
  const highlight = new Set(props.highlightLines ?? []);
  // UI-002: a long file rebuilds thousands of gutter rows on every keystroke.
  // The row list only changes with the line count or the highlighted lines, so it
  // is memoised instead of being recreated for each character typed.
  const highlightKey = (props.highlightLines ?? []).join(',');
  const gutter = useMemo(
    () =>
      Array.from({ length: lineCount }, (_, index) => (
        <div key={index} className={highlight.has(index + 1) ? 'hl' : undefined}>
          {index + 1}
        </div>
      )),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lineCount, highlightKey],
  );

  useEffect(() => {
    if (areaRef.current && gutterRef.current) {
      gutterRef.current.scrollTop = areaRef.current.scrollTop;
    }
  }, [props.value, props.highlightLines]);

  return (
    <div className="editor-wrap">
      <div className="editor-gutter" ref={gutterRef} aria-hidden="true">
        {gutter}
      </div>
      <textarea
        ref={areaRef}
        className="editor-area"
        value={props.value}
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
        aria-label={props.ariaLabel ?? 'ソースコード'}
        placeholder={props.placeholder}
        readOnly={props.readOnly}
        onChange={(event) => props.onChange(event.target.value)}
        onScroll={(event) => {
          if (gutterRef.current) gutterRef.current.scrollTop = event.currentTarget.scrollTop;
        }}
        onSelect={(event) => {
          if (!props.onLineFocus) return;
          const caret = event.currentTarget.selectionStart ?? 0;
          props.onLineFocus(props.value.slice(0, caret).split('\n').length);
        }}
        data-testid="source-editor"
      />
    </div>
  );
}

export function useDropFile(onFile: (file: File) => void) {
  const [active, setActive] = useState(false);
  const depth = useRef(0);
  const handlers = {
    onDragEnter: (event: React.DragEvent) => {
      event.preventDefault();
      depth.current += 1;
      setActive(true);
    },
    onDragOver: (event: React.DragEvent) => {
      event.preventDefault();
    },
    onDragLeave: (event: React.DragEvent) => {
      event.preventDefault();
      depth.current = Math.max(0, depth.current - 1);
      if (depth.current === 0) setActive(false);
    },
    onDrop: (event: React.DragEvent) => {
      event.preventDefault();
      depth.current = 0;
      setActive(false);
      const file = event.dataTransfer.files?.[0];
      if (file) onFile(file);
    },
  };
  return { active, handlers };
}

export function ToolPane(props: { title: string; actions?: ReactNode; children: ReactNode; foot?: ReactNode; className?: string; testId?: string }) {
  return (
    <section className={`pane ${props.className ?? ''}`} data-testid={props.testId}>
      <header className="pane-head">
        <span className="pane-title">{props.title}</span>
        {props.actions}
      </header>
      <div className="pane-body">{props.children}</div>
      {props.foot ? <footer className="pane-foot">{props.foot}</footer> : null}
    </section>
  );
}

export function EmptyHint(props: { title: string; children?: ReactNode }) {
  return (
    <div className="empty-hint">
      <strong style={{ color: 'var(--ink)', fontSize: 13 }}>{props.title}</strong>
      {props.children}
    </div>
  );
}
