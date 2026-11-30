import { useMemo } from 'react';
import type { ToolId } from '../adapters/types';
import { detectLanguage, parserFor, type Lang } from '../engine/parser';
import { extensionOf } from '../lib/fileKinds';
import { useShellActions } from '../lib/shellActions';

/**
 * WO-UAT-02 §4/§5 — the two controls every tool's source pane carries in its
 * header, ahead of the tool's own actions: one dropdown for the source language
 * and the button that opens this tool's prompt settings.
 *
 * The dropdown is a view of the language the parser already resolved from the
 * file name (and its content, when the name does not decide). Choosing another
 * language renames the file extension so the engine reads the source as that
 * language; the typed or loaded source text itself is never touched.
 */

/** Order the supported languages read in, taken from the parser registry itself. */
const LANGUAGE_ORDER: Lang[] = ['typescript', 'javascript', 'python', 'java', 'go', 'c', 'cpp', 'csharp'];

function swapExtension(fileName: string, extension: string): string {
  const current = extensionOf(fileName);
  const stem = current ? fileName.slice(0, fileName.length - current.length - 1) : fileName;
  return `${stem.trim() || 'source'}.${extension}`;
}

export function SourcePaneActions(props: {
  toolId: ToolId;
  fileName?: string;
  source?: string;
  onFileName?: (next: string) => void;
}) {
  const shell = useShellActions();
  const options = useMemo(
    () =>
      LANGUAGE_ORDER.map((language) => parserFor(language))
        .filter((parser): parser is NonNullable<typeof parser> => Boolean(parser))
        .map((parser) => ({ value: parser.language, label: parser.label, extension: parser.extensions[0] })),
    [],
  );
  const language = detectLanguage(props.fileName ?? '', props.source ?? '');
  // An unrecognised file name still has to be a real option, or the select would
  // silently claim the first language.
  const listed = options.some((option) => option.value === language) ? language : 'unknown';

  return (
    <>
      {props.onFileName ? (
        <label className="pane-lang" data-testid={`source-language-box-${props.toolId}`}>
          <span className="pane-lang-label">言語</span>
          <select
            className="btn btn-sm"
            aria-label="ソースの言語"
            value={listed}
            onChange={(event) => {
              const next = options.find((option) => option.value === event.target.value);
              if (!next) return;
              props.onFileName?.(swapExtension(props.fileName ?? '', next.extension));
            }}
            data-testid={`source-language-${props.toolId}`}
          >
            {listed === 'unknown' ? <option value="unknown">未判定</option> : null}
            {options.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <button
        type="button"
        className="btn btn-sm"
        onClick={() => shell.openPrompt(props.toolId)}
        title="このツールのプロンプトと Few-shot 例を設定します"
        data-testid={`prompt-open-${props.toolId}`}
      >
        プロンプト
      </button>
    </>
  );
}
