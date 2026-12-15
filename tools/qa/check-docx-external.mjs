#!/usr/bin/env node
/**
 * ADOP-WO-0002 B05 (P1) — DEF-01, read back by the reader that rejected it.
 *
 * `tests/def-01-docx-namespaces.test.ts` rebuilds a real-Word-shaped package and
 * writes it to `.qa-out/def-01/rebuilt.docx`. This script opens that file with
 * python-docx, the library that raised
 * `XMLSyntaxError: Namespace prefix a on graphic is not defined` on the unfixed
 * engine. It also re-saves the document through python-docx, so the package is proved
 * readable *and* rewritable by an independent OOXML implementation.
 *
 * python-docx is not a dependency of the product; when no interpreter can import it
 * the check reports SKIP (never PASS). `PYTHON=/path/to/python npm run qa:docx-external`
 * names the interpreter explicitly.
 */
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '../..');
const DOCX = join(ROOT, '.qa-out', 'def-01', 'rebuilt.docx');

const PROBE = 'import docx, sys; print(docx.__version__)';
const CHECK = `
import docx, sys, zipfile
path, out = sys.argv[1], sys.argv[2]
document = docx.Document(path)
shapes = len(document.inline_shapes)
paragraphs = len(document.paragraphs)
xml = zipfile.ZipFile(path).read('word/document.xml').decode('utf-8')
root = xml[xml.index('<w:document'):xml.index('>', xml.index('<w:document')) + 1]
assert 'xmlns:a=' in root, 'root has no xmlns:a'
assert 'xmlns:pic=' in root, 'root has no xmlns:pic'
assert '<a:graphic' in xml, 'no DrawingML graphic element'
document.save(out)
print(f'shapes={shapes} paragraphs={paragraphs}')
`;

const candidates = [process.env.PYTHON, '/workspace/.venv-ooxml/bin/python', 'python3', 'python'].filter(Boolean);
let python = null;
for (const candidate of candidates) {
  try {
    const version = execFileSync(candidate, ['-c', PROBE], { encoding: 'utf8' }).trim();
    python = { command: candidate, version };
    break;
  } catch {
    /* try the next interpreter */
  }
}

if (!existsSync(DOCX)) {
  console.log(`FAIL def-01/rebuilt.docx is missing — run npm run test -- tests/def-01-docx-namespaces.test.ts first`);
  process.exit(1);
}

if (!python) {
  console.log('SKIP python-docx is not installed for any candidate interpreter (PYTHON, .venv-ooxml, python3, python)');
  process.exit(0);
}

const out = DOCX.replace(/\.docx$/, '-python-docx.docx');
try {
  const result = execFileSync(python.command, ['-c', CHECK, DOCX, out], { encoding: 'utf8' }).trim();
  console.log(`PASS python-docx ${python.version} (${python.command}) opened ${result}`);
  console.log(`PASS python-docx re-saved the package (${out})`);
} catch (error) {
  console.log(`FAIL python-docx ${python.version} (${python.command}) rejected the rebuilt package:`);
  console.log(String(error.stderr || error.message).split('\n').slice(-8).join('\n'));
  process.exit(1);
}
