/**
 * Japanese (ja) — the public product's UI resources.
 *
 * These strings are the ones the shipped site already shows; they were moved here
 * verbatim from `src/App.tsx` and `src/adapters/registry.ts` when ADOP-WO-0002 B04
 * separated UI resources from the components. A build that selects the
 * `aomatsukan` profile renders exactly what it rendered before.
 */

import type { UiDictionary } from './types';

export const ja: UiDictionary = {
  locale: 'ja',
  shell: {
    documentTitle: 'HD2Lab 青松館（Aomatsukan）— 6-in-1 コード＆文書スイート',
    documentDescription:
      'HD2Lab 青松館（Aomatsukan）：仕様書・擬似コード・UML・テスト・書式を保つ docx 往復・仕様書からのコード生成。6つの開発ツールを、すべてブラウザ内で。',
    brandHome: '{displayName} ホーム',
    drawerOpen: 'ワークスペースを開く',
    drawerClose: 'ワークスペースを閉じる',
    menuOpen: 'メニューを開く',
    menuTitle: 'その他',
    modeAria: '現在のモード: {japanese} {label}。押すとツールを選択できます。',
    modeTitle: 'ツール（モード）を選択',
    sampleLoaded:
      '{root}/ を読み込みました（{files} ファイル · 索引 {indexed} ファイル · シンボル {symbols}）。エクスプローラーでファイルを選ぶと入力に読み込まれます。',
    close: '閉じる',
    themeToLight: 'Mist Pine（ライト）に切り替え',
    themeToDark: 'Deep Cedar（ダーク）に切り替え',
    featureUnavailable: 'この機能は現在のプロファイルでは無効化されています。',
  },
  tools: {
    shiori: {
      japanese: '枝織',
      label: '仕様書作成',
      tagline: 'ソースコードを契約水準の仕様書へ織り上げます。',
      longDescription:
        'TypeScript・JavaScript・Python・Java・Go を解析し、モジュール・型・シグネチャ・ガード・エラー経路・依存関係を抽出して、契約表と振る舞いルールを Markdown またはスタンドアロンの HTML として出力します。',
    },
    yayoi: {
      japanese: '弥生',
      label: '擬似コード',
      tagline: '文法のノイズを削り、思考だけを残します。',
      longDescription:
        '言語固有の記法を取り除き、制御フローを読みやすい擬似コードとして3つのスタイルで出力します。詳細・要約の2段階の深さと、元ソースへの行単位の対応付けを備えています。',
    },
    kozue: {
      japanese: '梢絵',
      label: 'UML自動設計',
      tagline: 'コードの形に合う図を、自動で選びます。',
      longDescription:
        'ソース構造から5種類の UML を採点し、最適な種類とその理由を提示したうえで、シーケンス図・クラス図・ステート図・アクティビティ図・コンポーネント図を Mermaid で描画します。パン・ズームと SVG／PNG 書き出しに対応しています。',
    },
    haruhi: {
      japanese: '春日',
      label: 'テスト生成',
      tagline: 'コードから、必要なテストケースを鍛え上げます。',
      longDescription:
        'ソースから正常系・境界値・ガード分岐・エラー経路を導き、Vitest／Jest・Pytest・JUnit 5・Go testing 向けの Given/When/Then 雛形を、未カバー分岐チェックリストとともに出力します。',
    },
    kotoha: {
      japanese: '琴葉',
      label: 'Docx↔MD往復',
      tagline: '言葉を直し、テンプレートはそのまま。',
      longDescription:
        '.docx を Markdown へ分解する際に、スタイル・テーマ・番号付け・ヘッダー・フッター・メディア・ページ設定をスタイルバンドルとして保持し、元の見た目を保ったまま有効な .docx へ再構築します。',
    },
    takane: {
      japanese: '貴音',
      label: '仕様書→コード',
      tagline: '仕様書から、動くコードの骨格を。',
      longDescription:
        '構造化された Markdown 仕様書から、型宣言・関数シグネチャ・ガード節・エラー経路・Doc コメントを備えたスキャフォールドを、Python・C・C++・MCU 向けに生成します。MCU は固定幅整数と静的バッファ、状態コードだけを使う組み込み向けの C です。枝織の出力をそのまま読み込めるので、コード→仕様書→コードの往復をブラウザ内で確かめられます。',
    },
  },
  artifactTypes: {
    specification: '仕様書',
    pseudocode: '疑似コード',
    'uml-diagram': 'UML 図',
    'test-suite': 'テストスイート',
    'markdown-document': 'Markdown 文書',
    'docx-document': 'DOCX 文書',
    'source-code': 'ソースコード',
    'multi-file-package': '複数ファイルパッケージ',
  },
  warnings: {
    section: 'セクション区切りは原本のまま保持されます（用紙・余白もそのまま）',
    'text-box': 'テキストボックス・図形を含む段落は原本のまま保持されます',
    footnote: '脚注を含む段落は原本のまま保持されます',
    endnote: '末尾脚注を含む段落は原本のまま保持されます',
    revision: '変更履歴（追跡された変更）を含む段落は原本のまま保持されます',
    math: '数式は原本のまま保持されます',
    'content-control': 'コンテンツコントロールは原本のまま保持されます',
    comment: 'コメントを含む段落は原本のまま保持されます',
    field: 'フィールド（目次・ページ番号・差し込み）を含む段落は原本のまま保持されます',
    drawing: '図形・グラフ・SmartArt は原本のまま保持されます',
    'floating-image': '浮動（アンカー）画像は配置を保つため原本のまま保持されます',
    'cell-paragraphs': 'セル内の複数の段落は 1 段落にまとめられます',
    'nested-table': '入れ子の表は原本のまま保持されます（編集はできません）',
    'merged-table': 'セル結合を含む表は原本のまま保持されます（編集はできません）',
    'no-header-row': '見出し行のない表は、Markdown の都合で空の見出し行を 1 行加えます',
    bookmark: 'ブックマーク位置は再構築時に失われます（本文は編集できます）',
  },
};
