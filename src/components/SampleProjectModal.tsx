import { useEffect, useMemo, useState } from 'react';
import { TOOLS } from '../adapters/registry';
import type { ToolId } from '../adapters/types';
import {
  sampleLanguagesFor,
  sampleProjectFileCount,
  sampleProjectsFor,
  sampleTypesFor,
  type SampleProject,
} from '../lib/sampleProjects';
import { loadSampleProject, type LoadSampleResult } from '../lib/sampleLoader';

/**
 * WO-UAT-03 §1/§3 — the one place samples live.
 *
 * The modal chooses the target tool (which is also the project type), the
 * programming language (or document language) and the project itself, then
 * loads it into the Workspace through `loadSampleProject`. It writes nothing
 * into a tool: after loading, the operator opens a file from the explorer, so
 * input reaches a pane the same way a real folder does.
 */
export function SampleProjectModal(props: {
  open: boolean;
  activeToolId: ToolId;
  onClose: () => void;
  onLoaded: (result: LoadSampleResult, project: SampleProject) => void;
}) {
  const [toolId, setToolId] = useState<ToolId>(props.activeToolId);
  const [typeId, setTypeId] = useState<string>(() => sampleTypesFor(props.activeToolId)[0]?.id ?? 'code');
  const types = useMemo(() => sampleTypesFor(toolId), [toolId]);
  const languages = useMemo(() => sampleLanguagesFor(toolId, typeId), [toolId, typeId]);
  const [language, setLanguage] = useState<string>(() => sampleLanguagesFor(props.activeToolId, 'code')[0]?.value ?? '');
  const projects = useMemo(() => sampleProjectsFor(toolId, typeId, language), [toolId, typeId, language]);
  const [projectId, setProjectId] = useState<string>('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Opening the modal starts from the tool the operator is looking at.
  useEffect(() => {
    if (!props.open) return;
    const nextType = sampleTypesFor(props.activeToolId)[0]?.id ?? 'code';
    const nextLanguage = sampleLanguagesFor(props.activeToolId, nextType)[0]?.value ?? '';
    setToolId(props.activeToolId);
    setTypeId(nextType);
    setLanguage(nextLanguage);
    setProjectId(sampleProjectsFor(props.activeToolId, nextType, nextLanguage)[0]?.id ?? '');
    setBusy(false);
    setError(null);
  }, [props.open, props.activeToolId]);

  // A tool or language change resets the project to the first one that still fits.
  useEffect(() => {
    if (!projects.some((project) => project.id === projectId)) setProjectId(projects[0]?.id ?? '');
  }, [projects, projectId]);

  const selected = projects.find((project) => project.id === projectId) ?? projects[0];

  if (!props.open) return null;

  const chooseTool = (id: ToolId) => {
    const nextType = sampleTypesFor(id)[0]?.id ?? 'code';
    const nextLanguage = sampleLanguagesFor(id, nextType)[0]?.value ?? '';
    setToolId(id);
    setTypeId(nextType);
    setLanguage(nextLanguage);
    setProjectId(sampleProjectsFor(id, nextType, nextLanguage)[0]?.id ?? '');
    setError(null);
  };

  const chooseType = (id: string) => {
    const nextLanguage = sampleLanguagesFor(toolId, id)[0]?.value ?? '';
    setTypeId(id);
    setLanguage(nextLanguage);
    setProjectId(sampleProjectsFor(toolId, id, nextLanguage)[0]?.id ?? '');
    setError(null);
  };

  const chooseLanguage = (value: string) => {
    setLanguage(value);
    setProjectId(sampleProjectsFor(toolId, typeId, value)[0]?.id ?? '');
    setError(null);
  };

  const load = async () => {
    if (!selected || busy) return;
    setBusy(true);
    setError(null);
    const result = await loadSampleProject(selected);
    setBusy(false);
    if (!result.ok) {
      setError(result.error ?? 'サンプルを読み込めませんでした。');
      return;
    }
    props.onLoaded(result, selected);
  };

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && props.onClose()}>
      <div
        className="modal sample-modal"
        role="dialog"
        aria-modal="true"
        aria-label="サンプルプロジェクト"
        data-testid="sample-modal"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <button type="button" className="icon-btn modal-close" aria-label="閉じる" onClick={props.onClose} data-testid="sample-close">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M5 5l14 14M19 5 5 19" strokeLinecap="round" />
          </svg>
        </button>
        <h2>
          <span className="jp">例</span>
          <span>サンプルプロジェクト</span>
        </h2>
        <p className="sample-lead">
          サンプルはワークスペースのプロジェクトとして読み込まれます。読み込んだあと、エクスプローラーでファイルを選ぶと各ツールの入力になります。
        </p>

        <section className="sample-step" aria-label="ツール">
          <h3>1. ツール</h3>
          <div className="sample-chips">
            {TOOLS.map((tool) => (
              <button
                key={tool.id}
                type="button"
                className="btn btn-sm"
                aria-pressed={tool.id === toolId}
                data-active={tool.id === toolId}
                onClick={() => chooseTool(tool.id)}
                data-testid={`sample-tool-${tool.id}`}
              >
                <span className="jp">{tool.japanese}</span> {tool.label}
              </button>
            ))}
          </div>
        </section>

        <section className="sample-step" aria-label="プロジェクト種別">
          <h3>2. プロジェクト種別</h3>
          <div className="sample-chips">
            {types.map((type) => (
              <button
                key={type.id}
                type="button"
                className="btn btn-sm"
                aria-pressed={type.id === typeId}
                data-active={type.id === typeId}
                onClick={() => chooseType(type.id)}
                data-testid={`sample-type-${type.id}`}
                title={type.description}
              >
                {type.label}
              </button>
            ))}
          </div>
        </section>

        <section className="sample-step" aria-label="言語">
          <h3>3. 言語</h3>
          <label className="sample-language">
            <select
              value={language}
              onChange={(event) => chooseLanguage(event.target.value)}
              aria-label="サンプルの言語"
              data-testid="sample-language"
              disabled={languages.length <= 1}
            >
              {languages.map((entry) => (
                <option key={entry.value} value={entry.value}>
                  {entry.label}
                </option>
              ))}
            </select>
            <span className="muted">
              {toolId === 'takane'
                ? '仕様書の言語は Markdown です。生成する言語は出力パネルで選びます。'
                : toolId === 'kotoha'
                  ? '文書の形式です。.docx と .md のどちらから始めるかを選びます。'
                  : 'ファイル拡張子から自動判定されます。'}
            </span>
          </label>
        </section>

        <section className="sample-step" aria-label="サンプルプロジェクト">
          <h3>4. サンプルプロジェクト</h3>
          <div className="sample-projects" role="radiogroup" aria-label="サンプルプロジェクト">
            {projects.map((project) => (
              <button
                key={project.id}
                type="button"
                role="radio"
                aria-checked={project.id === selected?.id}
                className={`sample-project${project.id === selected?.id ? ' active' : ''}`}
                onClick={() => setProjectId(project.id)}
                data-testid={`sample-project-${project.id}`}
              >
                <span className="sample-project-head">
                  <code>{project.root}/</code>
                  <span className="badge soft">{sampleProjectFileCount(project)} ファイル</span>
                </span>
                <span className="sample-project-desc">{project.description}</span>
                <span className="sample-project-entry muted">入口: {project.entry}</span>
              </button>
            ))}
            {!projects.length ? <p className="muted">この組み合わせのサンプルはありません。</p> : null}
          </div>
        </section>

        {error ? (
          <p className="err" role="alert" data-testid="sample-error">
            {error}
          </p>
        ) : null}

        <div className="sample-actions">
          <span className="muted" data-testid="sample-selection">
            {selected ? `${selected.root}/ · ${sampleProjectFileCount(selected)} ファイル` : '—'}
          </span>
          <button type="button" className="btn" onClick={props.onClose}>
            キャンセル
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => void load()}
            disabled={!selected || busy}
            data-testid="sample-load"
          >
            {busy ? '読み込み中…' : 'ワークスペースに読み込む'}
          </button>
        </div>
      </div>
    </div>
  );
}
