// @vitest-environment happy-dom
/**
 * WO-UAT-03 — the Workspace Sample Projects are real projects.
 *
 * Every built-in sample must be loadable through the same pipeline a picked
 * folder uses: safe paths, a README, an entry file the tool can read, a test
 * file, and a project index with symbols and dependencies. A sample that cannot
 * be parsed, or that would be rejected by the importer, fails here instead of in
 * front of the operator.
 */
import { describe, expect, it } from 'vitest';
import {
  SAMPLE_PROJECTS,
  findSampleProject,
  sampleLanguagesFor,
  sampleProjectsFor,
  sampleTypesFor,
} from '../src/lib/sampleProjects';
import { materialiseSampleProject, loadSampleProject } from '../src/lib/sampleLoader';
import { isSupportedProjectPath, projectFilesFromTexts, safeProjectPath } from '../src/lib/project/importSources';
import { buildProjectIndex } from '../src/engine/project';
import { detectLanguage } from '../src/engine/parser';
import type { ToolId } from '../src/adapters/types';

const CODE_TOOLS: ToolId[] = ['shiori', 'yayoi', 'kozue', 'haruhi'];
const ALL_TOOLS: ToolId[] = ['shiori', 'yayoi', 'kozue', 'haruhi', 'kotoha', 'takane'];

describe('WO-UAT-03 sample projects', () => {
  it('gives every tool, type and language a non-empty selection', () => {
    for (const tool of ALL_TOOLS) {
      const types = sampleTypesFor(tool);
      expect(types.length, `${tool}: project types`).toBeGreaterThan(0);
      for (const type of types) {
        const languages = sampleLanguagesFor(tool, type.id);
        expect(languages.length, `${tool}/${type.id}: languages`).toBeGreaterThan(0);
        for (const language of languages) {
          const projects = sampleProjectsFor(tool, type.id, language.value);
          expect(projects.length, `${tool}/${type.id}/${language.value}: projects`).toBeGreaterThan(0);
        }
      }
    }
  });

  it('has unique ids and a resolvable registry lookup', () => {
    const ids = SAMPLE_PROJECTS.map((project) => project.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(findSampleProject(id)?.id).toBe(id);
    expect(findSampleProject('nope')).toBeUndefined();
  });

  it('lays every project out as a hierarchical project with a safe README and entry', () => {
    for (const project of SAMPLE_PROJECTS) {
      const paths = project.files.map((file) => safeProjectPath(`${project.root}/${file.path}`));
      expect(new Set(paths).size, `${project.id}: duplicate paths`).toBe(paths.length);
      expect(paths.some((path) => path.endsWith('/README.md')), `${project.id}: README`).toBe(true);
      expect(paths, `${project.id}: entry file`).toContain(`${project.root}/${project.entry}`);
      // The single-file samples became projects, not injections.
      expect(project.files.length, `${project.id}: more than one file`).toBeGreaterThanOrEqual(4);
      for (const file of project.files) {
        if (file.kind === 'text') {
          expect(isSupportedProjectPath(file.path), `${project.id}/${file.path} must be importable`).toBe(true);
          expect(file.text.trim().length, `${project.id}/${file.path} is empty`).toBeGreaterThan(0);
        }
      }
    }
  });

  it('gives each code project src/include, tests and docs folders the tool can read', () => {
    for (const project of SAMPLE_PROJECTS.filter((entry) => entry.typeId === 'code')) {
      const dirs = new Set(project.files.map((file) => file.path.split('/')[0]));
      expect([...dirs].some((dir) => dir === 'src' || dir === 'internal' || dir === 'cmd'), project.id).toBe(true);
      // Java keeps its tests under src/test/java, Go beside the code as *_test.go.
      const hasTests = project.files.some(
        (file) => /(^|\/)tests?\//.test(file.path) || /\/test\//.test(file.path) || /_test\.[a-z]+$/i.test(file.path),
      );
      expect(hasTests, `${project.id}: tests`).toBe(true);
      expect(dirs.has('docs'), `${project.id}: docs`).toBe(true);
      const entry = project.files.find((file) => file.path === project.entry);
      expect(entry, `${project.id}: entry`).toBeTruthy();
      // The entry file's extension decides the language the parser will use.
      expect(detectLanguage(project.entry, entry?.text ?? ''), `${project.id}: entry language`).toBe(project.language);
    }
  });

  it('indexes every sample through the folder import pipeline', async () => {
    for (const project of SAMPLE_PROJECTS) {
      const { entries, textPaths } = await materialiseSampleProject(project);
      expect(entries.length, project.id).toBe(project.files.length);
      for (const entry of entries) expect(entry.path.startsWith(`${project.root}/`), entry.path).toBe(true);
      const texts = await Promise.all(
        entries.filter((entry) => textPaths.includes(entry.path)).map(async (entry) => ({ path: entry.path, text: await entry.file.text() })),
      );
      const sources = await projectFilesFromTexts(texts);
      expect(sources.files.length, `${project.id}: indexed files`).toBe(texts.length);
      const index = buildProjectIndex({ files: sources.files, skipped: sources.skipped });
      expect(index.stats.fileCount, project.id).toBeGreaterThanOrEqual(3);
      if (project.typeId === 'code') {
        expect(index.stats.symbolCount, `${project.id}: symbols`).toBeGreaterThan(0);
        expect(index.stats.dependencyCount, `${project.id}: dependencies`).toBeGreaterThan(0);
      }
    }
  });

  it('materialises the Kotoha DOCX sample as real OOXML bytes', async () => {
    const project = findSampleProject('kotoha-docx');
    expect(project).toBeTruthy();
    const { entries } = await materialiseSampleProject(project!);
    const docx = entries.find((entry) => entry.path.endsWith('documents/sample.docx'));
    expect(docx).toBeTruthy();
    const bytes = new Uint8Array(await docx!.file.arrayBuffer());
    expect(String.fromCharCode(bytes[0], bytes[1]), 'a .docx starts with PK').toBe('PK');
    expect(bytes.length).toBeGreaterThan(4000);
  });

  it('loads a sample into the workspace and reports what the index found', async () => {
    const project = findSampleProject('shiori-payment-service');
    expect(project).toBeTruthy();
    const result = await loadSampleProject(project!);
    expect(result.ok, result.error).toBe(true);
    expect(result.root).toBe('payment-service');
    expect(result.files).toBe(project!.files.length);
    expect(result.indexedFiles).toBe(result.files);
    expect(result.symbols).toBeGreaterThan(0);
    expect(result.entry).toBe('src/payment-service.ts');
  });

  it('keeps the single-file samples as the entry of the hierarchical project', async () => {
    const queue = findSampleProject('haruhi-job-queue');
    expect(queue, 'the job-queue sample exists').toBeTruthy();
    const entry = queue!.files.find((file) => file.path === queue!.entry);
    expect(entry?.text).toContain('export class JobQueue extends EventEmitter');
    expect(CODE_TOOLS).toContain(queue!.toolId);
  });
});
