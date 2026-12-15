/**
 * ADOP-WO-0002 B04 — UI resource sets stay in step.
 *
 * A locale dictionary is typed, so TypeScript already refuses a missing *section*.
 * These tests cover what the type cannot: the same key inside every open record, no
 * empty strings, and the reference locale still holding the exact strings the
 * shipped site shows (a copy change in the public product has to be deliberate).
 */

import { describe, expect, it } from 'vitest';
import { ja } from '../src/i18n/ja';
import { ko } from '../src/i18n/ko';
import { format } from '../src/i18n/types';
import { installUiDictionary, installUiLocale, labelFor, shellText, ui } from '../src/i18n';

const keys = (record: object) => Object.keys(record).sort();

describe('Japanese and Korean dictionaries', () => {
  it('declare the same shell keys', () => {
    expect(keys(ko.shell)).toEqual(keys(ja.shell));
  });

  it('declare the same tools with the same brand marks', () => {
    expect(keys(ko.tools)).toEqual(keys(ja.tools));
    for (const id of keys(ja.tools)) {
      expect(ja.tools[id as keyof typeof ja.tools].japanese).toBe(ko.tools[id as keyof typeof ko.tools].japanese);
    }
  });

  it('declare the same artifact-type and warning codes', () => {
    expect(keys(ko.artifactTypes)).toEqual(keys(ja.artifactTypes));
    expect(keys(ko.warnings)).toEqual(keys(ja.warnings));
  });

  it('hold no empty string', () => {
    const walk = (value: unknown, path: string, found: string[]) => {
      if (typeof value === 'string') {
        if (!value.trim()) found.push(path);
        return found;
      }
      if (value && typeof value === 'object') {
        for (const [key, child] of Object.entries(value)) walk(child, `${path}.${key}`, found);
      }
      return found;
    };
    for (const dictionary of [ja, ko]) {
      expect(walk(dictionary, dictionary.locale, []), `${dictionary.locale} has an empty string`).toEqual([]);
    }
  });
});

describe('the reference locale is the shipped copy', () => {
  it('keeps the public document title and the tool labels the site shows', () => {
    installUiLocale('ja');
    expect(ja.shell.documentTitle).toContain('HD2Lab 青松館（Aomatsukan）');
    expect(ja.tools.shiori.label).toBe('仕様書作成');
    expect(ja.tools.kotoha.label).toBe('Docx↔MD往復');
    expect(ja.tools.takane.label).toBe('仕様書→コード');
    expect(ja.artifactTypes.specification).toBe('仕様書');
  });

  it('falls back to the reference dictionary for an unknown locale', () => {
    expect(installUiLocale('fr' as never)).toBe(ja);
    expect(shellText('modeTitle')).toBe('ツール（モード）を選択');
  });

  it('substitutes only the placeholders it was given', () => {
    installUiLocale('ja');
    expect(
      shellText('modeAria', { japanese: '枝織', label: '仕様書作成' }),
    ).toBe('現在のモード: 枝織 仕様書作成。押すとツールを選択できます。');
    expect(format('{a} and {missing}', { a: 'x' })).toBe('x and {missing}');
  });

  it('resolves a machine code through the dictionary, then the engine fallback', () => {
    installUiLocale('ja');
    expect(labelFor('warnings', 'footnote', 'engine fallback')).toBe(
      '脚注を含む段落は原本のまま保持されます',
    );
    expect(labelFor('warnings', 'not-a-code', 'engine fallback')).toBe('engine fallback');
  });

  it('accepts a wrapper dictionary and stops on the next locale install', () => {
    installUiDictionary({
      ...ja,
      locale: 'en',
      shell: { ...ja.shell, menuTitle: 'More' },
    });
    expect(ui().shell.menuTitle).toBe('More');
    installUiLocale('ja');
    expect(ui().locale).toBe('ja');
  });
});
