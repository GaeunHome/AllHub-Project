"use client";

import { useRef, useState, type ChangeEvent, type ReactNode, type RefObject } from "react";
import { Fact, FactList } from "@/core/ui/fact-list";
import { FOCUS_FRAME } from "@/core/ui/focus-frame";
import { CardHeader } from "@/core/ui/page-header";
import { ACCOUNT_KINDS, ACCOUNT_KIND_LABELS, CATEGORY_KINDS, CATEGORY_KIND_LABELS, TRANSACTION_KINDS, TRANSACTION_KIND_LABELS } from "../../../lib/kinds";
import { UNCATEGORIZED_KEY, type MonthTotals } from "../../../lib/ledger";
import { formatTwd } from "../../../lib/money";
import { UNCATEGORIZED_LABEL } from "../../entry-display";
import type { ExpenseRow } from "../../expense-rows";
import { pausedName } from "../../format";
import { NO_FILTERS, filterRecords, groupByDate, hasFilters, recordTotals, type RecordFilters, type RecordItem } from "../../record-filter";
import { ExpenseList } from "../dashboard/expense-list";
import type { AccountChoice, CategoryOption } from "../forms/options";
import { RecordRow } from "./record-row";

type RecordListProps = {
  records: RecordItem[];
  accounts: AccountChoice[];
  categories: CategoryOption[];
  today: string;
  /** 工具列最前面的月份切換 由伺服器算好連結 */
  monthSwitcher: ReactNode;
  /** 沒有紀錄時的說明 表格與側欄的標題 例如本月或 9 月 */
  monthLabel: string;
  /** 側欄寫這個月的合計與各分類的支出 不跟著篩選 */
  month?: { totals: MonthTotals; expenses: ExpenseRow[] };
  /** 網址的 account 與 category 參數 伺服器已確認是自己的 空字串是不篩選 */
  initialAccount?: string;
  initialCategory?: string;
};

/** 在瀏覽器裡篩選 換條件不必再問伺服器 合計跟著篩選結果 */
export function RecordList({ records, accounts, categories, today, monthSwitcher, monthLabel, month, initialAccount = "", initialCategory = "" }: RecordListProps) {
  // 換月份時元件留著 篩選條件也留著
  const linked = { ...NO_FILTERS, account: initialAccount, category: initialCategory };
  const [filters, setFilters] = useState<RecordFilters>(linked);
  // 又從總覽點了別的帳戶或分類時換成那個條件
  // 換月份的連結不帶這兩個參數 篩選照舊
  const linkKey = `${initialAccount}|${initialCategory}`;
  const [seenLink, setSeenLink] = useState(linkKey);
  if (linkKey !== seenLink) {
    setSeenLink(linkKey);
    if (initialAccount !== "" || initialCategory !== "") setFilters(linked);
  }
  const firstFilter = useRef<HTMLSelectElement>(null);

  const shown = filterRecords(records, filters);
  const totals = recordTotals(shown);
  const filtered = hasFilters(filters);
  const change = (key: keyof RecordFilters) => (event: ChangeEvent<HTMLSelectElement>) => setFilters({ ...filters, [key]: event.target.value });
  const clearFilters = () => {
    setFilters(NO_FILTERS);
    // 清除篩選按完就不見了 焦點移到篩選 不掉到 body
    firstFilter.current?.focus();
  };
  // 側欄再點一次同一個分類就取消
  const pickCategory = (category: string) => setFilters({ ...filters, category: filters.category === category ? "" : category });
  const panel = month !== undefined && records.length > 0;

  return (
    // 外框一直都在 刪掉最後一筆換成空狀態時焦點也有地方去
    <div {...FOCUS_FRAME} className="stack">
      {/* 月份與篩選撐滿上面 下面的清單與本月合計才從同一條線開始 */}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        {monthSwitcher}
        {records.length > 0 && <RecordFilterSelects filters={filters} onChange={change} accounts={accounts} categories={categories} firstRef={firstFilter} />}
      </div>
      {records.length > 0 && <RecordSummary shown={shown.length} total={records.length} totals={totals} filtered={filtered} onClear={clearFilters} beside={panel} />}
      {/* 寬螢幕旁邊固定放這個月的合計 右邊才不會空一大塊 */}
      <div className="flex flex-col gap-8 xl:flex-row xl:items-start">
        <div className="stack min-w-0 flex-1">
          {records.length === 0 ? (
            <p className="text-ink">{monthLabel}還沒有紀錄。</p>
          ) : shown.length === 0 ? (
            <p className="text-ink">沒有符合篩選條件的紀錄。</p>
          ) : (
            // clip 不是捲動容器 表頭才停得住 圓角照樣裁掉
            <div className="card overflow-clip p-0">
              <table className="fin-records">
                <caption className="sr-only">{monthLabel}的紀錄</caption>
                <thead>
                  <tr>
                    <th scope="col" className="fin-records-date">
                      <span className="max-md:sr-only">日期</span>
                    </th>
                    <th scope="col" className="fin-records-category">
                      <span className="max-md:sr-only">分類</span>
                    </th>
                    <th scope="col" className="fin-records-name">
                      <span className="max-md:sr-only">名稱與備註</span>
                    </th>
                    <th scope="col" className="fin-records-account">
                      <span className="max-md:sr-only">帳戶</span>
                    </th>
                    <th scope="col" className="fin-records-amount">
                      <span className="max-md:sr-only">金額</span>
                    </th>
                    <th scope="col" className="fin-records-menu">
                      <span className="sr-only">選項</span>
                    </th>
                  </tr>
                </thead>
                {/* 一天一組 日期只寫在第一列 換一天的線深一點 */}
                {groupByDate(shown).map((group) => (
                  <tbody key={group.date}>
                    {group.records.map((record, index) => (
                      <RecordRow key={record.id} record={record} accounts={accounts} categories={categories} today={today} dayRows={index === 0 ? group.records.length : undefined} />
                    ))}
                  </tbody>
                ))}
              </table>
            </div>
          )}
        </div>
        {month && panel && <MonthPanel label={monthLabel} month={month} selected={filters.category} onSelect={pickCategory} />}
      </div>
    </div>
  );
}

function RecordTotal({ label, amount }: { label: string; amount: number }) {
  return (
    <div className="flex items-baseline gap-2">
      <dt className="text-ink-soft">{label}</dt>
      <dd>{formatTwd(amount)}</dd>
    </div>
  );
}

/** 只在寬螢幕出現 捲動清單時留在原位 點一個分類就篩選 */
function MonthPanel({ label, month, selected, onSelect }: { label: string; month: NonNullable<RecordListProps["month"]>; selected: string; onSelect: (category: string) => void }) {
  const { income, expense, saved } = month.totals;
  return (
    <section aria-labelledby="savings-month-panel" className="card stack hidden min-w-0 overflow-hidden xl:sticky xl:top-20 xl:flex xl:w-80 xl:shrink-0 2xl:w-96">
      <CardHeader id="savings-month-panel">{label}</CardHeader>
      <FactList>
        {/* 收入照漲的紅 支出照跌的綠 站長要的 */}
        <Fact label="收入">
          <span className={income > 0 ? "fin-up" : ""}>{formatTwd(income)}</span>
        </Fact>
        <Fact label="支出">
          <span className={expense > 0 ? "fin-down" : ""}>{formatTwd(expense)}</span>
        </Fact>
        <Fact label={saved < 0 ? "多花" : "存下"}>{formatTwd(Math.abs(saved))}</Fact>
      </FactList>
      {month.expenses.length > 0 && <ExpenseList rows={month.expenses} selected={selected} onSelect={onSelect} />}
    </section>
  );
}

type RecordFilterSelectsProps = {
  filters: RecordFilters;
  onChange: (key: keyof RecordFilters) => (event: ChangeEvent<HTMLSelectElement>) => void;
  accounts: RecordListProps["accounts"];
  categories: RecordListProps["categories"];
  /** 清除篩選後焦點移到第一個選單 */
  firstRef: RefObject<HTMLSelectElement | null>;
};

/** 帳戶 分類與類型 手機上三個選單並排很窄 不篩選時只寫欄位名 選了才寫名稱 帳戶與分類照種類分組 */
function RecordFilterSelects({ filters, onChange, accounts, categories, firstRef }: RecordFilterSelectsProps) {
  return (
    <div role="group" aria-label="篩選紀錄" className="grid w-full grid-cols-3 gap-2 lg:flex lg:w-auto">
      <select ref={firstRef} aria-label="帳戶" value={filters.account} onChange={onChange("account")} className="input min-w-0 lg:w-auto">
        <option value="">帳戶</option>
        {ACCOUNT_KINDS.map((kind) => {
          const ofKind = accounts.filter((account) => account.kind === kind);
          return (
            ofKind.length > 0 && (
              <optgroup key={kind} label={ACCOUNT_KIND_LABELS[kind]}>
                {ofKind.map((account) => (
                  <option key={account.id} value={account.id}>
                    {pausedName(account.name, account.active)}
                  </option>
                ))}
              </optgroup>
            )
          );
        })}
      </select>
      <select aria-label="分類" value={filters.category} onChange={onChange("category")} className="input min-w-0 lg:w-auto">
        <option value="">分類</option>
        {CATEGORY_KINDS.map((kind) => (
          <optgroup key={kind} label={CATEGORY_KIND_LABELS[kind]}>
            {categories
              .filter((category) => category.kind === kind)
              .map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
          </optgroup>
        ))}
        <option value={UNCATEGORIZED_KEY}>{UNCATEGORIZED_LABEL}</option>
      </select>
      <select aria-label="類型" value={filters.kind} onChange={onChange("kind")} className="input min-w-0 lg:w-auto">
        <option value="">類型</option>
        {TRANSACTION_KINDS.map((kind) => (
          <option key={kind} value={kind}>
            {TRANSACTION_KIND_LABELS[kind]}
          </option>
        ))}
      </select>
    </div>
  );
}

type RecordSummaryProps = {
  shown: number;
  total: number;
  totals: ReturnType<typeof recordTotals>;
  filtered: boolean;
  onClear: () => void;
  /** 寬螢幕旁邊有本月合計 沒篩選時這一行跟它重複 */
  beside: boolean;
};

/**
 * 篩選後幾筆與收入支出的合計 篩選時才有清除篩選
 * 寬螢幕沒篩選時跟旁邊的本月合計一樣 不重複寫 手機沒有旁邊那一欄 照樣寫
 */
function RecordSummary({ shown, total, totals, filtered, onClear, beside }: RecordSummaryProps) {
  return (
    <div className={`flex min-h-9 flex-wrap items-center gap-x-6 gap-y-1 text-ink fin-num tabular-nums ${beside && !filtered ? "xl:hidden" : ""}`}>
      {filtered && (
        <p>
          篩選後 {shown} 筆（共 {total} 筆）
        </p>
      )}
      <dl className="flex flex-wrap gap-x-6 gap-y-1">
        <RecordTotal label="收入" amount={totals.income} />
        <RecordTotal label="支出" amount={totals.expense} />
      </dl>
      {filtered && (
        <button type="button" onClick={onClear} className="btn-ghost btn-sm">
          清除篩選
        </button>
      )}
    </div>
  );
}
