import { useEffect, useState } from 'react';
import type { EngineDiagnostic } from '../adapters/types';
import { EngineDiagnostics } from './EngineDiagnostics';

/**
 * WO-UAT-03 §7 — diagnosis as an output-side action.
 *
 * The diagnostics list used to sit open under every result. It is the same
 * component, the same severities and the same export policy note, now behind
 * one button in the output pane header: a clean run says so in one line, and the
 * list is read when the operator asks for it.
 */
export function DiagnosticsAction(props: { diagnostics: EngineDiagnostic[] }) {
  const [open, setOpen] = useState(false);
  const errors = props.diagnostics.filter((item) => item.severity === 'error').length;
  const warnings = props.diagnostics.filter((item) => item.severity === 'warn').length;

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const label = !props.diagnostics.length ? '診断 なし' : warnings || errors ? `診断 ${props.diagnostics.length}` : `診断 ${props.diagnostics.length}`;

  return (
    <>
      <button
        type="button"
        className="btn btn-sm"
        onClick={() => setOpen(true)}
        data-testid="diagnostics-open"
        data-state={errors ? 'error' : warnings ? 'warn' : props.diagnostics.length ? 'info' : 'empty'}
        aria-haspopup="dialog"
        title={props.diagnostics.length ? '解析の診断を開く' : '診断はありません'}
      >
        {label}
      </button>
      {open ? (
        <div
          className="modal-backdrop"
          role="presentation"
          onMouseDown={(event) => event.target === event.currentTarget && setOpen(false)}
        >
          <div
            className="modal diagnostics-modal"
            role="dialog"
            aria-modal="true"
            aria-label="診断"
            data-testid="diagnostics-modal"
            onMouseDown={(event) => event.stopPropagation()}
          >
            <button type="button" className="icon-btn modal-close" aria-label="閉じる" onClick={() => setOpen(false)} data-testid="diagnostics-close">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M5 5l14 14M19 5 5 19" strokeLinecap="round" />
              </svg>
            </button>
            <h2>
              <span className="jp">診断</span>
              <span>解析の診断</span>
            </h2>
            {props.diagnostics.length ? (
              <EngineDiagnostics diagnostics={props.diagnostics} />
            ) : (
              <p className="muted" data-testid="diagnostics-empty">
                この結果に診断はありません（エラー 0 · 警告 0 · 情報 0）。
              </p>
            )}
          </div>
        </div>
      ) : null}
    </>
  );
}
