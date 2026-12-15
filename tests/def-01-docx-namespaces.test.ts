/**
 * ADOP-WO-0002 B05 (P1) — DEF-01: a rebuilt .docx that carries a picture keeps its
 * DrawingML namespaces.
 *
 * ADOP0004 has been shipping this fix locally in the vendored engine
 * (`packages/engine-core/src/upstream/tools/kotoha/write.ts`). Upstream wrote the
 * `<wp:inline>` picture paragraph as new text and declared `a:` / `pic:` only on the
 * original element, while the root `w:document` — copied from the source document —
 * carried no `xmlns:a` / `xmlns:pic` for a real Word file. The rebuilt XML was
 * namespace-unbound and Word, python-docx and lxml all rejected it:
 * `XMLSyntaxError: Namespace prefix a on graphic is not defined`.
 *
 * The fixture is written the way Word writes a document (`realWordPictureDocx`): the
 * prefixes are declared locally on `wp:inline`, not on the root. The engine's own
 * fixtures declare them on the root, which is why the defect was invisible upstream.
 *
 * `npm run qa:docx-external` additionally opens the rebuilt package with python-docx,
 * which is the reader that rejected it.
 */

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { realWordPictureDocx } from './fixtures/docx-fixtures';
import { adapterFor } from '../src/adapters/registry';

const DRAWING_MAIN = 'http://schemas.openxmlformats.org/drawingml/2006/main';
const DRAWING_PICTURE = 'http://schemas.openxmlformats.org/drawingml/2006/picture';

const request = (options: Record<string, unknown>) => ({
  toolId: 'kotoha' as const,
  sourceName: 'real-word.docx',
  source: '',
  mode: 'local-static' as const,
  options,
});

/** Decomposes the real-Word fixture, edits the Markdown and rebuilds it. */
async function roundTripWithPicture(): Promise<{ documentXml: string; bytes: Uint8Array; imageCount: number }> {
  const original = await realWordPictureDocx();
  const decomposed = await adapterFor('kotoha').run(
    request({ action: 'decompose', bytes: original, fileName: 'real-word.docx' }) as never,
  );
  const output = decomposed.output as { markdown: string; bundle: unknown };
  const bundle = output.bundle as { stats: { images?: number } };
  const imageCount = bundle.stats.images ?? 0;
  expect(imageCount).toBeGreaterThan(0);

  const rebuilt = await adapterFor('kotoha').run(
    request({ action: 'rebuild', markdown: `${output.markdown}\n\nA paragraph added after the round trip.\n`, bundle }) as never,
  );
  const docx = (rebuilt.output as { docx?: Uint8Array }).docx;
  expect(docx).toBeDefined();
  const zip = await JSZip.loadAsync(docx!);
  const documentXml = (await zip.file('word/document.xml')?.async('string')) ?? '';
  expect(documentXml.length).toBeGreaterThan(0);
  return { documentXml, bytes: docx!, imageCount };
}

/**
 * Every `prefix:element` in the rebuilt document must have its prefix declared in
 * scope (on the root element or on an ancestor). The shared parser is deliberately
 * not namespace-aware, so the binding is checked directly against the declarations
 * the writer emitted — the same rule a conforming XML parser applies.
 */
function unboundPrefixes(xml: string): string[] {
  const declared = new Set<string>();
  const rootTag = /<w:document\b[^>]*>/.exec(xml)?.[0] ?? '';
  for (const match of rootTag.matchAll(/\sxmlns:([\w.-]+)=/g)) declared.add(match[1]);
  // `wp:inline` carries the local declaration for the picture it contains.
  for (const inline of xml.match(/<wp:inline\b[^>]*>/g) ?? []) {
    for (const match of inline.matchAll(/\sxmlns:([\w.-]+)=/g)) declared.add(match[1]);
  }
  const used = new Set<string>();
  for (const match of xml.matchAll(/<\/?([\w.-]+):[\w.-]+/g)) used.add(match[1]);
  return [...used].filter((prefix) => !declared.has(prefix));
}

describe('DEF-01 — DrawingML namespaces survive the kotoha rebuild', () => {
  it('starts from a document whose root carries no xmlns:a / xmlns:pic', async () => {
    const original = await realWordPictureDocx();
    const zip = await JSZip.loadAsync(original);
    const root = /<w:document\b[^>]*>/.exec((await zip.file('word/document.xml')!.async('string')) ?? '')?.[0] ?? '';
    expect(root).not.toContain('xmlns:a=');
    expect(root).not.toContain('xmlns:pic=');
  });

  it('declares a and pic on the rebuilt document element', async () => {
    const { documentXml } = await roundTripWithPicture();
    const rootTag = /<w:document\b[^>]*>/.exec(documentXml)?.[0] ?? '';
    expect(rootTag).toContain(`xmlns:a="${DRAWING_MAIN}"`);
    expect(rootTag).toContain(`xmlns:pic="${DRAWING_PICTURE}"`);
  });

  it('re-declares the namespaces on the regenerated wp:inline picture', async () => {
    const { documentXml } = await roundTripWithPicture();
    const inlines = documentXml.match(/<wp:inline\b[^>]*>/g) ?? [];
    expect(inlines.length).toBeGreaterThan(0);
    for (const inline of inlines) {
      expect(inline).toContain(`xmlns:a="${DRAWING_MAIN}"`);
      expect(inline).toContain(`xmlns:pic="${DRAWING_PICTURE}"`);
    }
    // The frame properties the unfixed writer dropped are restored with the namespaces.
    expect(documentXml).toContain('<wp:cNvGraphicFramePr>');
    expect(documentXml).toContain('<a:graphicFrameLocks');
  });

  it('leaves no prefix unbound in the rebuilt document', async () => {
    const { documentXml } = await roundTripWithPicture();
    expect(unboundPrefixes(documentXml)).toEqual([]);
    expect(documentXml).toContain('<a:graphic>');
    expect(documentXml).toContain('<pic:pic>');
  });

  it('keeps the media part and the picture relationship', async () => {
    const { bytes, imageCount } = await roundTripWithPicture();
    const zip = await JSZip.loadAsync(bytes);
    const media = Object.keys(zip.files).filter((name) => name.startsWith('word/media/') && !zip.files[name].dir);
    expect(media.length).toBe(imageCount);
    const rels = (await zip.file('word/_rels/document.xml.rels')?.async('string')) ?? '';
    expect(rels).toMatch(/relationships\/image/);
    // The picture bytes are still a JPEG stream (SOI marker), not a re-encoded empty part.
    const photo = media.find((name) => /\.jpe?g$/i.test(name));
    expect(photo).toBeDefined();
    const jpeg = await zip.file(photo!)!.async('uint8array');
    expect([jpeg[0], jpeg[1], jpeg[2]]).toEqual([0xff, 0xd8, 0xff]);

    // Evidence for `npm run qa:docx-external`, which opens this package with
    // python-docx — the reader that rejected the unfixed rebuild.
    const outDir = join(process.cwd(), '.qa-out', 'def-01');
    mkdirSync(outDir, { recursive: true });
    writeFileSync(join(outDir, 'rebuilt.docx'), bytes);
  });
});
