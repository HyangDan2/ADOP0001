/**
 * WO-UAT-03 — the Workspace Sample Projects.
 *
 * Every built-in example is a *project*, not a string a pane injects into its
 * editor: a README, the source under `src/`, a companion module, a test file and
 * a short design note, arranged the way the tool's language is normally laid
 * out. The Workspace Sample Project Modal loads one through the same import and
 * indexing pipeline a folder pick uses (`loadSampleProject`), so subfolders,
 * language detection, symbol analysis and Project Intelligence all behave
 * exactly as they do for the operator's own files.
 *
 * The single-file examples that used to sit behind per-pane buttons are kept in
 * `src/tools/samples.ts` and `src/tools/takane/samples.ts` (the unit tests read
 * them); here they become the entry file of a project, and nothing is lost.
 */

import type { ToolId } from '../adapters/types';
import {
  GO_SAMPLE,
  JAVA_SAMPLE,
  JS_SAMPLE,
  PY_ASYNC_SAMPLE,
  PY_SAMPLE,
  TS_PIPELINE_SAMPLE,
  TS_SAMPLE,
} from '../tools/samples';
import { CACHE_SPEC, ORDER_SPEC, PAYMENT_SPEC } from '../tools/takane/samples';
import { SAMPLE_MARKDOWN as KOTOHA_MARKDOWN, buildSampleDocx } from '../tools/kotoha/sample';

export type SampleFileKind = 'text' | 'docx';

export interface SampleFile {
  /** POSIX path relative to the project root. */
  path: string;
  kind: SampleFileKind;
  /** UTF-8 body for text files; empty for a generated document. */
  text: string;
  /** Produces the bytes of a generated file (`.docx`). */
  bytes?: () => Promise<Uint8Array>;
}

export interface SampleProjectType {
  id: string;
  label: string;
  description: string;
}

export interface SampleLanguage {
  value: string;
  label: string;
}

export interface SampleProject {
  id: string;
  toolId: ToolId;
  typeId: string;
  language: string;
  languageLabel: string;
  title: string;
  description: string;
  /** Folder name the project is loaded into. */
  root: string;
  /** The file the operator most likely opens first. */
  entry: string;
  files: SampleFile[];
}

const TOOL_NAME: Record<ToolId, { jp: string; purpose: string }> = {
  shiori: { jp: '枝織', purpose: 'ソースコードから契約水準の仕様書を作る' },
  yayoi: { jp: '弥生', purpose: 'ソースコードから擬似コードを作る' },
  kozue: { jp: '梢絵', purpose: 'ソースコードから UML を描く' },
  haruhi: { jp: '春日', purpose: 'ソースコードからテストを生成する' },
  kotoha: { jp: '琴葉', purpose: '文書を Markdown と .docx の間で往復させる' },
  takane: { jp: '貴音', purpose: 'Markdown 仕様書からコードの骨格を生成する' },
};

function text(path: string, body: string): SampleFile {
  return { path, kind: 'text', text: body };
}

function readme(input: {
  toolId: ToolId;
  title: string;
  language: string;
  entry: string;
  summary: string;
  tree: string[];
}): SampleFile {
  const tool = TOOL_NAME[input.toolId];
  return text(
    'README.md',
    [
      `# ${input.title}`,
      '',
      input.summary,
      '',
      `## このプロジェクトの使い方（${tool.jp}）`,
      '',
      `1. 左のワークスペースでこのフォルダを展開します。`,
      `2. \`${input.entry}\` をクリックすると${tool.jp}の入力に読み込まれます（${tool.purpose}）。`,
      '3. 出力パネルで結果を確認し、右上の **エクスポート** から書き出します。',
      '',
      '## 構成',
      '',
      '```text',
      ...input.tree,
      '```',
      '',
      '## メモ',
      '',
      `- 言語: ${input.language}（ファイル拡張子から自動判定されます）`,
      '- このプロジェクトはアプリに同梱のサンプルです。編集しても保存元は変更されません。',
      '- プロジェクト全体は「解析」→「プロジェクト分析」で索引（シンボル・依存・循環）にかけられます。',
      '',
    ].join('\n'),
  );
}

/* ------------------------------------------------------------------ */
/* Code projects — one kit per language                                */
/* ------------------------------------------------------------------ */

interface CodeKit {
  language: string;
  languageLabel: string;
  /** Project id suffix, root folder and title are derived from it. */
  slug: string;
  title: string;
  summary: string;
  entry: string;
  main: string;
  companions: SampleFile[];
}

function codeKit(input: Omit<CodeKit, 'companions'> & { companions: SampleFile[] }): CodeKit {
  return input;
}

const TYPESCRIPT_PAYMENT: CodeKit = codeKit({
  language: 'typescript',
  languageLabel: 'TypeScript',
  slug: 'payment-service',
  title: 'payment-service',
  summary: '決済サービス。上限・通貨・リトライ・請求書の突き合わせを 1 クラスにまとめた例です。',
  entry: 'src/payment-service.ts',
  main: TS_SAMPLE,
  companions: [
    text(
      'src/invoice-repository.ts',
      `/** サンプルの PaymentService が使う請求書ストア（メモリ実装）。 */

export interface Invoice {
  id: string;
  settled: boolean;
  amount: number;
}

export class InvoiceRepository {
  private readonly invoices = new Map<string, Invoice>();

  constructor(seed: Invoice[] = []) {
    for (const invoice of seed) this.invoices.set(invoice.id, invoice);
  }

  async find(id: string): Promise<Invoice | undefined> {
    return this.invoices.get(id);
  }

  async markSettled(id: string): Promise<void> {
    const invoice = this.invoices.get(id);
    if (!invoice) throw new Error(\`unknown invoice: \${id}\`);
    this.invoices.set(id, { ...invoice, settled: true });
  }
}
`,
    ),
    text(
      'src/mailer.ts',
      `/** 入金完了メールの送信口。サンプルでは送信ログを残すだけです。 */

export async function sendReceipt(invoiceId: string, amount: number): Promise<void> {
  if (!invoiceId) throw new Error('invoiceId is required');
  if (amount <= 0) throw new Error('amount must be positive');
  receipts.push({ invoiceId, amount, sentAt: new Date().toISOString() });
}

export const receipts: { invoiceId: string; amount: number; sentAt: string }[] = [];
`,
    ),
    text(
      'tests/payment-service.test.ts',
      `import { describe, expect, it } from 'vitest';
import { InvoiceRepository } from '../src/invoice-repository';
import { PaymentService } from '../src/payment-service';

describe('PaymentService', () => {
  it('rejects an empty invoice id', async () => {
    const service = new PaymentService(new InvoiceRepository());
    await expect(service.charge({ invoiceId: '', amount: 10 })).rejects.toThrow('invoiceId is required');
  });

  it('declines a currency outside the supported list', async () => {
    const service = new PaymentService(new InvoiceRepository());
    const result = await service.charge({ invoiceId: 'inv-1', amount: 10, currency: 'GBP' });
    expect(result.status).toBe('declined');
  });

  it('returns the settled invoice without charging twice', async () => {
    const repository = new InvoiceRepository([{ id: 'inv-2', settled: true, amount: 25 }]);
    const service = new PaymentService(repository);
    const result = await service.charge({ invoiceId: 'inv-2', amount: 25 });
    expect(result.status).toBe('settled');
    expect(result.id).toBe('inv-2');
  });
});
`,
    ),
    text(
      'docs/design.md',
      `# Design — payment-service

## 責務

| レイヤー | 責務 |
| --- | --- |
| PaymentService | 入力検証・上限判定・リトライ・入金確定 |
| InvoiceRepository | 請求書の読み取りと確定状態の保存 |
| mailer | 入金完了通知 |

## 決めたこと

- 金額の上限は 1 トランザクション 50,000。超えたら例外にして呼び出し側で分割する。
- 未対応通貨は例外ではなく \`declined\` を返す（オペレーターが再試行できる）。
- ゲートウェイは 3 回までリトライし、最後の失敗だけ例外にする。

## 未対応

- 部分返金（\`refund\` は仕様のみ）
- 通貨ごとの端数処理
`,
    ),
  ],
});

const TYPESCRIPT_PIPELINE: CodeKit = codeKit({
  language: 'typescript',
  languageLabel: 'TypeScript',
  slug: 'result-pipeline',
  title: 'result-pipeline',
  summary: '結果をまとめて変換するパイプライン。キャッシュ・再試行・順序保持を扱います。',
  entry: 'src/result-pipeline.ts',
  main: TS_PIPELINE_SAMPLE,
  companions: [
    text(
      'src/cache-store.ts',
      `/** 結果パイプラインが使うキャッシュの最小インターフェースとメモリ実装。 */

export interface CacheStore<K, V> {
  get(key: K): Promise<V | undefined>;
  set(key: K, value: V): Promise<void>;
}

export class MemoryCacheStore<K, V> implements CacheStore<K, V> {
  private readonly entries = new Map<K, V>();

  async get(key: K): Promise<V | undefined> {
    return this.entries.get(key);
  }

  async set(key: K, value: V): Promise<void> {
    this.entries.set(key, value);
  }
}
`,
    ),
    text(
      'tests/result-pipeline.test.ts',
      `import { describe, expect, it } from 'vitest';
import { MemoryCacheStore } from '../src/cache-store';
import { ResultPipeline } from '../src/result-pipeline';

describe('ResultPipeline', () => {
  const cache = () => new MemoryCacheStore<string, string>();
  const keyOf = (item: { id: string }) => item.id;

  it('returns an empty list for an empty input', async () => {
    const pipeline = new ResultPipeline(cache(), keyOf);
    const outcome = await pipeline.run([], async () => 'x');
    expect(outcome).toEqual({ ok: true, value: [] });
  });

  it('keeps the input order while transforming', async () => {
    const pipeline = new ResultPipeline(cache(), keyOf);
    const outcome = await pipeline.run(
      [{ id: 'a', payload: 1 }, { id: 'b', payload: 2 }],
      async (item) => String(item * 2),
    );
    expect(outcome.ok && outcome.value).toEqual(['2', '4']);
  });

  it('rejects an empty key', async () => {
    const pipeline = new ResultPipeline(cache(), () => '');
    await expect(pipeline.run([{ id: 'a', payload: 1 }], async () => 'x')).rejects.toThrow('empty key');
  });
});
`,
    ),
    text(
      'docs/design.md',
      `# Design — result-pipeline

## 流れ

1. 各エンベロープのキーを \`keyOf\` で決める（空キーは型で弾く）。
2. キャッシュに当たれば変換を飛ばす。
3. 外れたら最大 3 回まで変換を試し、成功した値をキャッシュへ書く。

## 決めたこと

- 出力順は入力順のまま（並列化しても順序を崩さない）。
- 失敗は例外ではなく \`Outcome\` で返す（呼び出し側が部分成功を扱える）。
`,
    ),
  ],
});

const JAVASCRIPT_QUEUE: CodeKit = codeKit({
  language: 'javascript',
  languageLabel: 'JavaScript',
  slug: 'job-queue',
  title: 'job-queue',
  summary: '同時実行数を絞った小さなジョブキュー。1 回だけ再試行し、状態をイベントで通知します。',
  entry: 'src/job-queue.js',
  main: JS_SAMPLE,
  companions: [
    text(
      'src/index.js',
      `export { JobQueue, createQueue } from './job-queue.js';

/** サンプルの動作確認用に、失敗するジョブを 1 つ混ぜた配列を作ります。 */
export function demoJobs(count = 4) {
  if (count <= 0) throw new RangeError('count must be positive');
  return Array.from({ length: count }, (_, index) => ({
    id: \`job-\${index + 1}\`,
    payload: { index, shouldFail: index === 1 },
  }));
}
`,
    ),
    text(
      'tests/job-queue.test.js',
      `import { describe, expect, it } from 'vitest';
import { JobQueue } from '../src/job-queue.js';

describe('JobQueue', () => {
  it('requires a handler', () => {
    expect(() => new JobQueue()).toThrow(TypeError);
  });

  it('rejects a job without an id', () => {
    const queue = new JobQueue(async () => undefined);
    expect(() => queue.add({ payload: 1 })).toThrow('job.id is required');
  });

  it('retries a failing job once', async () => {
    let calls = 0;
    const queue = new JobQueue(async () => {
      calls += 1;
      if (calls === 1) throw new Error('transient');
      return 'ok';
    });
    queue.add({ id: 'job-1', payload: 1 });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(calls).toBe(2);
    expect(queue.size).toBe(0);
  });
});
`,
    ),
    text(
      'docs/usage.md',
      `# Usage — job-queue

\`\`\`js
import { createQueue } from './src/index.js';

const queue = createQueue(async (payload) => {
  // ここで実際の仕事をする
  return payload.index;
}, { concurrency: 2 });

queue.on('completed', (id, result) => console.log(id, result));
queue.on('failed', (id, error) => console.error(id, error));

queue.add({ id: 'job-1', payload: { index: 1 } });
\`\`\`

## 決めたこと

- 失敗は 1 回だけ再試行し、2 回目で \`failed\` を出す（無限リトライはしない）。
- 同時実行数は既定 4。\`concurrency\` で変更できる。
`,
    ),
  ],
});

const PYTHON_ACCOUNT: CodeKit = codeKit({
  language: 'python',
  languageLabel: 'Python',
  slug: 'account-service',
  title: 'account-service',
  summary: 'アカウント登録と無効化。ロール検証・重複登録・通知送信を含む例です。',
  entry: 'src/account_service.py',
  main: PY_SAMPLE,
  companions: [
    text(
      'src/store.py',
      `"""アカウントの保存先。サンプルではメモリ上にだけ保持します。"""

from typing import Optional

from account_service import Account


class MemoryStore:
    def __init__(self) -> None:
        self._accounts: dict[str, Account] = {}

    def find_by_email(self, email: str) -> Optional[Account]:
        return self._accounts.get(email.strip().lower())

    def save(self, account: Account) -> None:
        self._accounts[account.email.strip().lower()] = account


class ToastNotifier:
    """通知の送信口。実際のメール送信は行いません。"""

    def __init__(self) -> None:
        self.sent: list[tuple[str, str]] = []

    def send(self, email: str, template: str) -> None:
        if not email:
            raise ValueError("email is required")
        self.sent.append((email, template))
`,
    ),
    text(
      'tests/test_account_service.py',
      `import pytest

from store import MemoryStore, ToastNotifier
from account_service import AccountService


def service() -> tuple[AccountService, MemoryStore, ToastNotifier]:
    store = MemoryStore()
    notifier = ToastNotifier()
    return AccountService(store, notifier), store, notifier


def test_register_rejects_invalid_email() -> None:
    account_service, _, _ = service()
    with pytest.raises(ValueError):
        account_service.register("not-an-email")


def test_register_rejects_unknown_role() -> None:
    account_service, _, _ = service()
    with pytest.raises(ValueError):
        account_service.register("ops@example.com", role="owner")


def test_register_is_idempotent() -> None:
    account_service, _, notifier = service()
    first = account_service.register("ops@example.com")
    second = account_service.register("ops@example.com")
    assert first is second
    assert notifier.sent == [("ops@example.com", "welcome")]


def test_deactivate_returns_false_when_already_inactive() -> None:
    account_service, _, _ = service()
    account_service.register("ops@example.com")
    assert account_service.deactivate("ops@example.com") is True
    assert account_service.deactivate("ops@example.com") is False
`,
    ),
    text(
      'docs/usage.md',
      `# Usage — account-service

\`\`\`python
from store import MemoryStore, ToastNotifier
from account_service import AccountService

service = AccountService(MemoryStore(), ToastNotifier())
service.register("ops@example.com", role="editor")
service.deactivate("ops@example.com")
\`\`\`

## 決めたこと

- メールアドレスは \`@\` の有無だけを検証する（厳密な RFC 検証はしない）。
- 同じメールの再登録は既存アカウントを返す（通知は 1 回だけ）。
- ロールは \`admin\` / \`editor\` / \`viewer\` のみ。
`,
    ),
  ],
});

const PYTHON_ASYNC: CodeKit = codeKit({
  language: 'python',
  languageLabel: 'Python',
  slug: 'async-repository',
  title: 'async-repository',
  summary: '非同期リポジトリ。正規化・件数上限・並列取得を扱う例です。',
  entry: 'src/async_repository.py',
  main: PY_ASYNC_SAMPLE,
  companions: [
    text(
      'src/client.py',
      `"""AsyncRepository が依存するクエリクライアントの代役。"""

from typing import Any


class FakeClient:
    def __init__(self, rows: dict[str, list[dict[str, Any]]] | None = None) -> None:
        self.rows = rows or {}

    async def query(self, key: str) -> list[dict[str, Any]]:
        if not key:
            raise ValueError("key is required")
        return self.rows.get(key, [])
`,
    ),
    text(
      'tests/test_async_repository.py',
      `import asyncio

import pytest

from client import FakeClient
from async_repository import AsyncRepository


def test_normalise_trims_and_lowercases() -> None:
    assert AsyncRepository.normalise("  Ops@Example.COM ") == "ops@example.com"


def test_connect_requires_dsn() -> None:
    with pytest.raises(ValueError):
        asyncio.run(AsyncRepository.connect(""))


def test_fetch_many_rejects_too_many_emails() -> None:
    repository = AsyncRepository(FakeClient())
    with pytest.raises(ValueError):
        asyncio.run(repository.fetch_many([f"user{index}@example.com" for index in range(101)]))


def test_fetch_many_skips_missing_accounts() -> None:
    client = FakeClient({"ops@example.com": [{"roles": ["admin"]}]})
    repository = AsyncRepository(client)
    found = asyncio.run(repository.fetch_many(["ops@example.com", "ghost@example.com"]))
    assert list(found) == ["ops@example.com"]
    assert found["ops@example.com"].is_admin is True
`,
    ),
    text(
      'docs/usage.md',
      `# Usage — async-repository

\`\`\`python
import asyncio
from client import FakeClient
from async_repository import AsyncRepository

repository = asyncio.run(AsyncRepository.connect("memory://accounts", client=FakeClient()))
account = asyncio.run(repository.fetch("Ops@Example.com"))
\`\`\`

## 決めたこと

- メールは小文字・前後空白除去に正規化してから引く。
- \`fetch_many\` は 100 件まで。超えたら例外にして呼び出し側で分割する。
- 見つからないアカウントは例外にせず結果から落とす。
`,
    ),
  ],
});

const JAVA_INVOICE: CodeKit = codeKit({
  language: 'java',
  languageLabel: 'Java',
  slug: 'invoice-service',
  title: 'invoice-service',
  summary: '請求書サービス。顧客 ID・明細の検証と合計計算を扱う Java の例です。',
  entry: 'src/main/java/com/hd2lab/billing/InvoiceService.java',
  main: JAVA_SAMPLE,
  companions: [
    text(
      'src/main/java/com/hd2lab/billing/Invoice.java',
      `package com.hd2lab.billing;

import java.util.List;

public record Invoice(String customerId, List<LineItem> lines, double total) {
}
`,
    ),
    text(
      'src/main/java/com/hd2lab/billing/LineItem.java',
      `package com.hd2lab.billing;

public record LineItem(String description, double amount) {
}
`,
    ),
    text(
      'src/main/java/com/hd2lab/billing/InvoiceRepository.java',
      `package com.hd2lab.billing;

import java.util.HashMap;
import java.util.Map;
import java.util.Optional;

/** In-memory invoice store used by {@link InvoiceService}. */
public class InvoiceRepository {

    private final Map<String, Invoice> invoices = new HashMap<>();

    public void save(Invoice invoice) {
        if (invoice == null) {
            throw new IllegalArgumentException("invoice is required");
        }
        invoices.put(invoice.customerId() + "#" + invoices.size(), invoice);
    }

    public Optional<Invoice> findById(String id) {
        if (id == null || id.isBlank()) {
            return Optional.empty();
        }
        return invoices.values().stream()
                .filter(invoice -> invoice.customerId().equals(id))
                .findFirst();
    }
}
`,
    ),
    text(
      'src/test/java/com/hd2lab/billing/InvoiceServiceTest.java',
      `package com.hd2lab.billing;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import java.util.List;
import org.junit.jupiter.api.Test;

class InvoiceServiceTest {

    private final InvoiceService service = new InvoiceService(new InvoiceRepository());

    @Test
    void rejectsBlankCustomer() {
        assertThrows(IllegalArgumentException.class, () -> service.create(" ", List.of()));
    }

    @Test
    void rejectsNegativeLineAmount() {
        assertThrows(IllegalStateException.class,
                () -> service.create("cust-1", List.of(new LineItem("fee", -1))));
    }

    @Test
    void sumsLineAmounts() {
        Invoice invoice = service.create("cust-1", List.of(new LineItem("fee", 10), new LineItem("tax", 2)));
        assertEquals(12, invoice.total());
    }
}
`,
    ),
    text(
      'docs/design.md',
      `# Design — invoice-service

## 責務

| 型 | 責務 |
| --- | --- |
| InvoiceService | 入力検証・合計計算・保存の呼び出し |
| InvoiceRepository | 請求書の保存と検索（メモリ実装） |
| Invoice / LineItem | 不変の値オブジェクト |

## 決めたこと

- 明細が空、または 200 行を超える請求書は受け付けない。
- 負の明細金額は呼び出し側のバグとして例外にする。
- 合計はサービス側で計算し、値オブジェクトには計算済みの値だけを渡す。
`,
    ),
  ],
});

const GO_BILLING: CodeKit = codeKit({
  language: 'go',
  languageLabel: 'Go',
  slug: 'billing-service',
  title: 'billing-service',
  summary: '課金サービス。ゲートウェイ認可・上限判定・状態コードを扱う Go の例です。',
  entry: 'internal/billing/service.go',
  main: GO_SAMPLE,
  companions: [
    text(
      'internal/billing/store.go',
      `package billing

import "errors"

// Store is the persistence the service needs; the sample ships a memory implementation.
type Store interface {
	MarkSettled(invoiceID string) error
}

type memoryStore struct {
	settled map[string]bool
}

// NewMemoryStore returns an empty in-memory store.
func NewMemoryStore() Store {
	return &memoryStore{settled: map[string]bool{}}
}

func (s *memoryStore) MarkSettled(invoiceID string) error {
	if invoiceID == "" {
		return errors.New("invoice id is required")
	}
	s.settled[invoiceID] = true
	return nil
}
`,
    ),
    text(
      'cmd/service/main.go',
      `package main

import (
	"fmt"

	"hd2lab.local/billing/internal/billing"
)

func main() {
	store := billing.NewMemoryStore()
	service := billing.NewService(approveAll{}, store)
	status, err := service.Charge(billing.Charge{InvoiceID: "inv-1", Amount: 1200, Currency: "KRW"})
	if err != nil {
		fmt.Println("charge failed:", err)
		return
	}
	fmt.Println("charge status:", status)
}

type approveAll struct{}

func (approveAll) Authorize(amount int, currency string) (bool, error) {
	return amount > 0 && currency != "", nil
}
`,
    ),
    text(
      'internal/billing/service_test.go',
      `package billing

import "testing"

type approveAll struct{}

func (approveAll) Authorize(amount int, currency string) (bool, error) { return true, nil }

func TestChargeRejectsEmptyInvoiceID(t *testing.T) {
	service := NewService(approveAll{}, NewMemoryStore())
	if _, err := service.Charge(Charge{Amount: 10, Currency: "KRW"}); err == nil {
		t.Fatal("expected an error for an empty invoice id")
	}
}

func TestChargeRejectsAmountAboveLimit(t *testing.T) {
	service := NewService(approveAll{}, NewMemoryStore())
	if _, err := service.Charge(Charge{InvoiceID: "inv-1", Amount: maxAmount + 1}); err == nil {
		t.Fatal("expected an error for an amount above the limit")
	}
}

func TestChargeSettles(t *testing.T) {
	service := NewService(approveAll{}, NewMemoryStore())
	status, err := service.Charge(Charge{InvoiceID: "inv-1", Amount: 100, Currency: "KRW"})
	if err != nil || status != "settled" {
		t.Fatalf("expected settled, got %q (%v)", status, err)
	}
}
`,
    ),
    text(
      'docs/design.md',
      `# Design — billing-service

## 責務

| 型 | 責務 |
| --- | --- |
| Service | 入力検証・認可呼び出し・確定処理 |
| Gateway | 決済ゲートウェイ（インターフェース） |
| Store | 請求書の確定状態の保存（インターフェース） |

## 決めたこと

- \`Charge\` は金額上限を超えたらエラー。呼び出し側が分割する。
- ゲートウェイが拒否した場合はエラーではなく \`declined\` を返す。
- 依存はインターフェースで受け取り、テストでは差し替える。
`,
    ),
  ],
});

const C_GATEWAY: CodeKit = codeKit({
  language: 'c',
  languageLabel: 'C',
  slug: 'sensor-gateway',
  title: 'sensor-gateway',
  summary: 'センサー読み取りのゲートウェイ。状態コード・範囲クランプ・フレーム組み立てを扱う C11 の例です。',
  entry: 'src/sensor_gateway.c',
  main: `#include "sensor_gateway.h"

static int initialised = 0;

sg_status sg_init(void) {
  initialised = 1;
  return SG_OK;
}

int32_t sg_clamp(int32_t value, int32_t low, int32_t high) {
  if (low > high) {
    return value;
  }
  if (value < low) {
    return low;
  }
  if (value > high) {
    return high;
  }
  return value;
}

sg_status sg_read_channel(uint8_t channel, sg_reading *out) {
  if (!initialised) {
    return SG_ERR_BUSY;
  }
  if (out == NULL) {
    return SG_ERR_ARGUMENT;
  }
  if (channel >= SG_MAX_CHANNELS) {
    return SG_ERR_RANGE;
  }
  out->channel = channel;
  out->value = sg_clamp((int32_t)channel * 640, 0, SG_MAX_READING);
  return SG_OK;
}

sg_status sg_read_frame(sg_frame *frame) {
  size_t index = 0;
  if (frame == NULL) {
    return SG_ERR_ARGUMENT;
  }
  frame->count = 0;
  frame->dropped = 0;
  for (index = 0; index < SG_MAX_CHANNELS; index += 1) {
    sg_reading reading;
    sg_status status = sg_read_channel((uint8_t)index, &reading);
    if (status != SG_OK) {
      frame->dropped += 1;
      continue;
    }
    frame->readings[frame->count] = reading;
    frame->count += 1;
  }
  if (frame->count == 0) {
    return SG_ERR_BUSY;
  }
  return SG_OK;
}
`,
  companions: [
    text(
      'include/sensor_gateway.h',
      `#ifndef SENSOR_GATEWAY_H
#define SENSOR_GATEWAY_H

#include <stddef.h>
#include <stdint.h>

#define SG_MAX_CHANNELS 8
#define SG_MAX_READING 4096

typedef enum {
  SG_OK = 0,
  SG_ERR_ARGUMENT = 1,
  SG_ERR_RANGE = 2,
  SG_ERR_BUSY = 3
} sg_status;

typedef struct {
  uint8_t channel;
  int32_t value;
} sg_reading;

typedef struct {
  sg_reading readings[SG_MAX_CHANNELS];
  size_t count;
  uint32_t dropped;
} sg_frame;

sg_status sg_init(void);
int32_t sg_clamp(int32_t value, int32_t low, int32_t high);
sg_status sg_read_channel(uint8_t channel, sg_reading *out);
sg_status sg_read_frame(sg_frame *frame);

#endif
`,
    ),
    text(
      'tests/test_sensor_gateway.c',
      `#include <assert.h>
#include <stdio.h>

#include "../include/sensor_gateway.h"

int main(void) {
  sg_reading reading;
  sg_frame frame;

  assert(sg_read_channel(0, &reading) == SG_ERR_BUSY);
  assert(sg_init() == SG_OK);
  assert(sg_read_channel(0, NULL) == SG_ERR_ARGUMENT);
  assert(sg_read_channel(SG_MAX_CHANNELS, &reading) == SG_ERR_RANGE);
  assert(sg_read_channel(1, &reading) == SG_OK);
  assert(reading.channel == 1);
  assert(sg_clamp(9000, 0, SG_MAX_READING) == SG_MAX_READING);
  assert(sg_read_frame(&frame) == SG_OK);
  assert(frame.count == SG_MAX_CHANNELS);
  assert(frame.dropped == 0);

  printf("sensor_gateway: all checks passed\\n");
  return 0;
}
`,
    ),
    text(
      'docs/design.md',
      `# Design — sensor-gateway

## 責務

| 単位 | 責務 |
| --- | --- |
| \`sg_read_channel\` | 1 チャンネル分の読み取りと範囲クランプ |
| \`sg_read_frame\` | 全チャンネルをまとめたフレームの組み立て |
| \`sg_clamp\` | 生値を 0〜\`SG_MAX_READING\` に収める |

## 決めたこと

- 例外は使わず、すべて \`sg_status\` で返す（MCU の C と同じ流儀）。
- 未初期化のまま読むと \`SG_ERR_BUSY\`。呼び出し順の誤りを値で示す。
- 読み取りに失敗したチャンネルは握りつぶさず \`dropped\` に数える。
`,
    ),
  ],
});

const CPP_ROUTER: CodeKit = codeKit({
  language: 'cpp',
  languageLabel: 'C++',
  slug: 'packet-router',
  title: 'packet-router',
  summary: 'パケットの振り分け。enum class の状態コードと固定長バッファを扱う C++17 の例です。',
  entry: 'src/packet_router.cpp',
  main: `#include "packet_router.hpp"

#include <algorithm>

namespace hd2lab {

bool PacketRouter::registerRoute(std::uint8_t code, Handler handler) {
  if (code == 0) {
    lastError_ = RouterError::invalidCode;
    return false;
  }
  if (!handler) {
    lastError_ = RouterError::invalidHandler;
    return false;
  }
  if (routes_.count(code) > 0) {
    lastError_ = RouterError::duplicateRoute;
    return false;
  }
  routes_.emplace(code, std::move(handler));
  lastError_ = RouterError::none;
  return true;
}

RouterError PacketRouter::route(const Packet& packet) const {
  if (packet.size == 0) {
    return RouterError::emptyPacket;
  }
  if (packet.size > kMaxPayload) {
    return RouterError::oversized;
  }
  const auto found = routes_.find(packet.code);
  if (found == routes_.end()) {
    return RouterError::noRoute;
  }
  found->second(packet);
  return RouterError::none;
}

std::size_t PacketRouter::clampPayload(std::size_t size) {
  return std::min(size, kMaxPayload);
}

}  // namespace hd2lab
`,
  companions: [
    text(
      'include/packet_router.hpp',
      `#ifndef PACKET_ROUTER_HPP
#define PACKET_ROUTER_HPP

#include <cstddef>
#include <cstdint>
#include <functional>
#include <unordered_map>

namespace hd2lab {

constexpr std::size_t kMaxPayload = 1024;

enum class RouterError {
  none = 0,
  invalidCode,
  invalidHandler,
  duplicateRoute,
  emptyPacket,
  oversized,
  noRoute,
};

struct Packet {
  std::uint8_t code;
  std::size_t size;
  const std::uint8_t* payload;
};

class PacketRouter {
 public:
  using Handler = std::function<void(const Packet&)>;

  bool registerRoute(std::uint8_t code, Handler handler);
  RouterError route(const Packet& packet) const;
  static std::size_t clampPayload(std::size_t size);
  RouterError lastError() const { return lastError_; }

 private:
  std::unordered_map<std::uint8_t, Handler> routes_;
  RouterError lastError_ = RouterError::none;
};

}  // namespace hd2lab

#endif
`,
    ),
    text(
      'tests/packet_router_test.cpp',
      `#include <cassert>
#include <cstdint>
#include <iostream>

#include "../include/packet_router.hpp"

int main() {
  hd2lab::PacketRouter router;
  bool handled = false;

  assert(!router.registerRoute(0, [](const hd2lab::Packet&) {}));
  assert(router.registerRoute(2, [&handled](const hd2lab::Packet&) { handled = true; }));
  assert(!router.registerRoute(2, [](const hd2lab::Packet&) {}));

  const std::uint8_t body[4] = {1, 2, 3, 4};
  assert(router.route({2, sizeof(body), body}) == hd2lab::RouterError::none);
  assert(handled);
  assert(router.route({9, sizeof(body), body}) == hd2lab::RouterError::noRoute);
  assert(router.route({2, 0, body}) == hd2lab::RouterError::emptyPacket);
  assert(hd2lab::PacketRouter::clampPayload(4096) == hd2lab::kMaxPayload);

  std::cout << "packet_router: all checks passed\\n";
  return 0;
}
`,
    ),
    text(
      'docs/design.md',
      `# Design — packet-router

## 責務

| 型 | 責務 |
| --- | --- |
| \`PacketRouter\` | コードごとのハンドラ登録と振り分け |
| \`RouterError\` | 失敗理由を値で返す状態コード |
| \`Packet\` | 固定長のペイロード参照 |

## 決めたこと

- 例外ではなく \`RouterError\` を返す（組み込み側の C 実装と揃える）。
- 同じコードの二重登録は失敗させる。上書きは呼び出し側が明示的に解除してから行う。
- ペイロードは \`kMaxPayload\` を超えたら \`oversized\`。切り詰めは \`clampPayload\` で明示的に。
`,
    ),
  ],
});

const CSHARP_LEDGER: CodeKit = codeKit({
  language: 'csharp',
  languageLabel: 'C#',
  slug: 'ledger',
  title: 'ledger',
  summary: '台帳サービス。ガード節・上限・残高集計を扱う C# の例です。',
  entry: 'src/Ledger.cs',
  main: `using System;
using System.Collections.Generic;

namespace HD2Lab.Ledger
{
    public sealed class Ledger
    {
        private const decimal MaxAmount = 50000m;
        private readonly ILedgerStore store;

        public Ledger(ILedgerStore store)
        {
            this.store = store ?? throw new ArgumentNullException(nameof(store));
        }

        public Entry Post(string accountId, decimal amount)
        {
            if (string.IsNullOrWhiteSpace(accountId))
            {
                throw new ArgumentException("accountId is required", nameof(accountId));
            }
            if (amount <= 0)
            {
                throw new ArgumentOutOfRangeException(nameof(amount), "amount must be positive");
            }
            if (amount > MaxAmount)
            {
                throw new ArgumentOutOfRangeException(nameof(amount), "amount exceeds the per-entry limit");
            }
            var entry = new Entry(Guid.NewGuid().ToString("n"), accountId, amount);
            store.Save(entry);
            return entry;
        }

        public decimal Balance(string accountId)
        {
            if (string.IsNullOrWhiteSpace(accountId))
            {
                throw new ArgumentException("accountId is required", nameof(accountId));
            }
            return store.Sum(accountId);
        }

        public IReadOnlyList<Entry> Recent(string accountId, int limit = 20)
        {
            if (limit <= 0)
            {
                throw new ArgumentOutOfRangeException(nameof(limit), "limit must be positive");
            }
            return store.Recent(accountId, limit);
        }
    }

    public sealed record Entry(string Id, string AccountId, decimal Amount);
}
`,
  companions: [
    text(
      'src/ILedgerStore.cs',
      `using System.Collections.Generic;

namespace HD2Lab.Ledger
{
    public interface ILedgerStore
    {
        void Save(Entry entry);
        decimal Sum(string accountId);
        IReadOnlyList<Entry> Recent(string accountId, int limit);
    }

    public sealed class MemoryLedgerStore : ILedgerStore
    {
        private readonly Dictionary<string, List<Entry>> entries = new Dictionary<string, List<Entry>>();

        public void Save(Entry entry)
        {
            if (entry == null) throw new System.ArgumentNullException(nameof(entry));
            if (!entries.TryGetValue(entry.AccountId, out var list))
            {
                list = new List<Entry>();
                entries[entry.AccountId] = list;
            }
            list.Add(entry);
        }

        public decimal Sum(string accountId)
        {
            decimal total = 0m;
            if (!entries.TryGetValue(accountId, out var list)) return total;
            foreach (var entry in list) total += entry.Amount;
            return total;
        }

        public IReadOnlyList<Entry> Recent(string accountId, int limit)
        {
            if (!entries.TryGetValue(accountId, out var list)) return new List<Entry>();
            var start = System.Math.Max(0, list.Count - limit);
            return list.GetRange(start, list.Count - start);
        }
    }
}
`,
    ),
    text(
      'tests/LedgerTests.cs',
      `using System;
using HD2Lab.Ledger;
using Xunit;

namespace HD2Lab.Ledger.Tests
{
    public class LedgerTests
    {
        private static Ledger NewLedger() => new Ledger(new MemoryLedgerStore());

        [Fact]
        public void RejectsEmptyAccount()
        {
            Assert.Throws<ArgumentException>(() => NewLedger().Post(" ", 10m));
        }

        [Fact]
        public void RejectsAmountAboveLimit()
        {
            Assert.Throws<ArgumentOutOfRangeException>(() => NewLedger().Post("acct-1", 50001m));
        }

        [Fact]
        public void SumsPostedEntries()
        {
            var ledger = NewLedger();
            ledger.Post("acct-1", 10m);
            ledger.Post("acct-1", 2.5m);
            Assert.Equal(12.5m, ledger.Balance("acct-1"));
        }
    }
}
`,
    ),
    text(
      'docs/design.md',
      `# Design — ledger

## 責務

| 型 | 責務 |
| --- | --- |
| \`Ledger\` | 入力検証・記帳・残高集計 |
| \`ILedgerStore\` | 保存と集計の境界 |
| \`MemoryLedgerStore\` | サンプル用のメモリ実装 |

## 決めたこと

- 1 件あたりの上限は 50,000。超えたら例外にして呼び出し側が分割する。
- 口座 ID が空なら例外。空のまま記帳された台帳は集計できない。
- 集計はストア側に置き、台帳は検証と委譲だけを行う。
`,
    ),
  ],
});

const CODE_KITS: readonly CodeKit[] = [
  TYPESCRIPT_PAYMENT,
  TYPESCRIPT_PIPELINE,
  JAVASCRIPT_QUEUE,
  PYTHON_ACCOUNT,
  PYTHON_ASYNC,
  JAVA_INVOICE,
  GO_BILLING,
  C_GATEWAY,
  CPP_ROUTER,
  CSHARP_LEDGER,
];

/** The order languages read in the modal, matching the parser registry. */
const LANGUAGE_ORDER = ['typescript', 'javascript', 'python', 'java', 'go', 'c', 'cpp', 'csharp'] as const;

const CODE_TOOLS: readonly ToolId[] = ['shiori', 'yayoi', 'kozue', 'haruhi'];

function codeProjectsFor(toolId: ToolId): SampleProject[] {
  return CODE_KITS.map((kit) => {
    const entryName = kit.entry.split('/').pop() ?? kit.entry;
    const tree = [...kit.companions.map((file) => file.path), kit.entry]
      .sort((a, b) => a.localeCompare(b))
      .map((path) => `  ${path}`);
    return {
      id: `${toolId}-${kit.slug}`,
      toolId,
      typeId: 'code',
      language: kit.language,
      languageLabel: kit.languageLabel,
      title: kit.title,
      description: kit.summary,
      root: `${kit.slug}`,
      entry: kit.entry,
      files: [
        readme({
          toolId,
          title: kit.title,
          language: kit.languageLabel,
          entry: kit.entry,
          summary: kit.summary,
          tree: [`${kit.slug}/`, ...tree],
        }),
        text(kit.entry, kit.main),
        ...kit.companions,
        text(
          'docs/handoff.md',
          [
            `# Handoff — ${kit.title}`,
            '',
            `- 入口: \`${kit.entry}\`（${entryName}）`,
            `- 言語: ${kit.languageLabel}`,
            '- 生成元: HD2Lab 青松館の同梱サンプル',
            '- 変更点はこのファイルに追記する（README は構成の説明だけを保つ）',
            '',
          ].join('\n'),
        ),
      ],
    };
  });
}

/* ------------------------------------------------------------------ */
/* Takane — specification projects                                     */
/* ------------------------------------------------------------------ */

function takaneProjects(): SampleProject[] {
  const specs = [
    {
      slug: 'payment-service',
      title: 'payment-service',
      markdown: PAYMENT_SPEC,
      summary: '決済サービスの仕様書。契約表・振る舞い・エラー経路が揃った枝織の出力形式です。',
      acceptance: [
        '# 受け入れ条件 — payment-service',
        '',
        '| # | 条件 | 期待 |',
        '| --- | --- | --- |',
        '| 1 | invoiceId が空 | 例外 `invoiceId is required` |',
        '| 2 | amount が 0 以下 | 例外 `amount must be positive` |',
        '| 3 | 未対応通貨 | `declined` を返す |',
        '| 4 | 上限超過 | 例外 `amount exceeds the per-transaction limit` |',
        '',
      ].join('\n'),
    },
    {
      slug: 'order-workflow',
      title: 'order-workflow',
      markdown: ORDER_SPEC,
      summary: '注文ワークフローの仕様書。状態遷移とガード条件を Markdown で表した例です。',
      acceptance: [
        '# 受け入れ条件 — order-workflow',
        '',
        '- 在庫が不足している注文は `backorder` に落ちる。',
        '- 決済が失敗した注文は `cancelled` に落ち、在庫を戻す。',
        '- 同じ注文 ID の再送は 1 回だけ処理する。',
        '',
      ].join('\n'),
    },
    {
      slug: 'cache-store',
      title: 'cache-store',
      markdown: CACHE_SPEC,
      summary: 'キャッシュストアの仕様書。容量上限・期限切れ・削除の振る舞いを扱います。',
      acceptance: [
        '# 受け入れ条件 — cache-store',
        '',
        '- 容量上限を超えたら最も古い項目から落とす。',
        '- 期限切れの項目は読み取り時に削除する。',
        '- 存在しないキーの削除は成功として扱う。',
        '',
      ].join('\n'),
    },
  ];
  return specs.map((spec) => ({
    id: `takane-${spec.slug}`,
    toolId: 'takane' as ToolId,
    typeId: 'spec',
    language: 'markdown',
    languageLabel: 'Markdown',
    title: spec.title,
    description: spec.summary,
    root: `${spec.slug}-spec`,
    entry: 'docs/specification.md',
    files: [
      readme({
        toolId: 'takane',
        title: `${spec.title}（仕様書プロジェクト）`,
        language: 'Markdown',
        entry: 'docs/specification.md',
        summary: spec.summary,
        tree: [`${spec.slug}-spec/`, '  README.md', '  docs/', '    specification.md', '    acceptance.md', '  notes.md'],
      }),
      text('docs/specification.md', spec.markdown),
      text('docs/acceptance.md', spec.acceptance),
      text(
        'notes.md',
        [
          `# メモ — ${spec.title}`,
          '',
          '- 仕様書は `docs/specification.md` が正。受け入れ条件は `docs/acceptance.md`。',
          '- 生成する言語は出力パネルの「生成する言語」で切り替える（Python / C / C++ / MCU）。',
          '- 生成コードは英語のまま。TODO は実装者が埋める。',
          '',
        ].join('\n'),
      ),
    ],
  }));
}

/* ------------------------------------------------------------------ */
/* Kotoha — document projects                                          */
/* ------------------------------------------------------------------ */

function kotohaProjects(): SampleProject[] {
  return [
    {
      id: 'kotoha-docx',
      toolId: 'kotoha',
      typeId: 'docx',
      language: 'docx',
      languageLabel: 'DOCX',
      title: 'DOCX 文書プロジェクト',
      description:
        'スタイル・ヘッダー・フッター・表・画像を持つ実際の .docx を生成し、往復の起点にします。',
      root: 'kotoha-sample',
      entry: 'documents/sample.docx',
      files: [
        readme({
          toolId: 'kotoha',
          title: 'kotoha-sample（DOCX）',
          language: 'DOCX',
          entry: 'documents/sample.docx',
          summary: '琴葉の往復サンプル。生成した .docx を開くと Markdown に分解され、再構築で元の体裁に戻ります。',
          tree: ['kotoha-sample/', '  README.md', '  documents/', '    sample.docx', '    sample.md', '  docs/', '    round-trip.md'],
        }),
        { path: 'documents/sample.docx', kind: 'docx', text: '', bytes: buildSampleDocx },
        text('documents/sample.md', KOTOHA_MARKDOWN),
        text(
          'docs/round-trip.md',
          [
            '# 往復の手順',
            '',
            '1. ワークスペースで `documents/sample.docx` を開く（Markdown に分解されます）。',
            '2. 本文を編集する。',
            '3. 「.docx に変換」で成果物を作り、「エクスポート」から書き出す。',
            '4. 書き出した .docx を開き直すと、往復チェック（見出し・段落・表・コード・原本保持）が表示されます。',
            '',
            '`documents/sample.md` は同じ本文の Markdown 版です。Markdown → DOCX の確認に使えます。',
            '',
          ].join('\n'),
        ),
      ],
    },
    {
      id: 'kotoha-markdown',
      toolId: 'kotoha',
      typeId: 'markdown',
      language: 'markdown',
      languageLabel: 'Markdown',
      title: 'Markdown 文書プロジェクト',
      description:
        '実際の .md を生成し、スタイル基準の .docx を読み込んだあとで本文だけを差し替える流れを試せます。',
      root: 'kotoha-sample',
      entry: 'documents/sample.md',
      files: [
        readme({
          toolId: 'kotoha',
          title: 'kotoha-sample（Markdown）',
          language: 'Markdown',
          entry: 'documents/sample.md',
          summary: 'Markdown から .docx を作るためのサンプル。本文だけを差し替える往復に向いています。',
          tree: ['kotoha-sample/', '  README.md', '  documents/', '    sample.md', '    appendix.md', '  docs/', '    style-notes.md'],
        }),
        text('documents/sample.md', KOTOHA_MARKDOWN),
        text(
          'documents/appendix.md',
          [
            '# 付録 — 表とコードの確認',
            '',
            '| ブロック | 往復後に残る |',
            '| --- | --- |',
            '| 見出し | はい（スタイル維持） |',
            '| 表 | はい |',
            '| コードブロック | はい（Code スタイル） |',
            '',
            '```text',
            'Kotoha: docx -> Markdown -> docx',
            '```',
            '',
          ].join('\n'),
        ),
        text(
          'docs/style-notes.md',
          [
            '# スタイル基準について',
            '',
            '琴葉は空のテンプレートを持ちません。Markdown の本文だけを差し替えるには、先にスタイル基準となる .docx か `.kotoha.json` を読み込む必要があります。',
            '',
            '1. 同じワークスペースの `sample.docx`（DOCX プロジェクト）を先に開く。',
            '2. そのあと `documents/sample.md` を開くと、本文だけが入れ替わります（スタイルバンドルはそのまま）。',
            '',
          ].join('\n'),
        ),
      ],
    },
  ];
}

/* ------------------------------------------------------------------ */
/* Public registry                                                     */
/* ------------------------------------------------------------------ */

export const SAMPLE_PROJECTS: readonly SampleProject[] = [
  ...CODE_TOOLS.flatMap((toolId) => codeProjectsFor(toolId)),
  ...takaneProjects(),
  ...kotohaProjects(),
];

const TYPE_LABEL: Record<string, SampleProjectType> = {
  code: { id: 'code', label: 'コードプロジェクト', description: 'ソース・テスト・設計メモを持つファイル構成' },
  spec: { id: 'spec', label: '仕様書プロジェクト', description: 'Markdown 仕様書と受け入れ条件' },
  docx: { id: 'docx', label: 'DOCX 文書プロジェクト', description: '体裁を持つ .docx を生成して往復する' },
  markdown: { id: 'markdown', label: 'Markdown 文書プロジェクト', description: '.md から .docx を作る' },
};

const TYPE_ORDER: Record<ToolId, string[]> = {
  shiori: ['code'],
  yayoi: ['code'],
  kozue: ['code'],
  haruhi: ['code'],
  takane: ['spec'],
  kotoha: ['docx', 'markdown'],
};

export function sampleTypesFor(toolId: ToolId): SampleProjectType[] {
  return TYPE_ORDER[toolId].map((id) => TYPE_LABEL[id]);
}

export function sampleLanguagesFor(toolId: ToolId, typeId: string): SampleLanguage[] {
  const projects = SAMPLE_PROJECTS.filter((project) => project.toolId === toolId && project.typeId === typeId);
  const seen = new Map<string, string>();
  for (const project of projects) {
    if (!seen.has(project.language)) seen.set(project.language, project.languageLabel);
  }
  const ordered = [...seen.entries()];
  if (toolId === 'shiori' || toolId === 'yayoi' || toolId === 'kozue' || toolId === 'haruhi') {
    ordered.sort(
      (a, b) =>
        LANGUAGE_ORDER.indexOf(a[0] as (typeof LANGUAGE_ORDER)[number]) -
        LANGUAGE_ORDER.indexOf(b[0] as (typeof LANGUAGE_ORDER)[number]),
    );
  }
  return ordered.map(([value, label]) => ({ value, label }));
}

export function sampleProjectsFor(toolId: ToolId, typeId: string, language: string): SampleProject[] {
  return SAMPLE_PROJECTS.filter(
    (project) => project.toolId === toolId && project.typeId === typeId && project.language === language,
  );
}

export function findSampleProject(id: string): SampleProject | undefined {
  return SAMPLE_PROJECTS.find((project) => project.id === id);
}

/** Total files a project writes, for the modal's summary line. */
export function sampleProjectFileCount(project: SampleProject): number {
  return project.files.length;
}
