import { Fragment, createElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { stylesheetRules } from "@/dev/stylesheet";
import { escapeRegExp, fieldNames, markup as render, selectedOption, selectOf, textOf } from "@/dev/test-helpers";
import type { RecordItem } from "../../../record-filter";

// 視窗與選單關著時不算繪內容 換成直接算繪才看得到修改的表單與刪除鈕
vi.mock("@/core/ui/dialog", { spy: true });
vi.mock("@/core/ui/more-menu", () => import("@/dev/more-menu-stub"));
// 刪除鈕 要看交給它的 action 與確認訊息
vi.mock("@/core/ui/action-button", { spy: true });
vi.mock("../../../actions-records", () => ({ deleteTransactionAction: vi.fn(), updateTransactionAction: vi.fn(), addTransactionAction: vi.fn() }));
// 看代號有沒有用投資頁同一個樣子畫
vi.mock("../../visuals", { spy: true });

const dialog = await import("@/core/ui/dialog");
const { ActionButton } = await import("@/core/ui/action-button");
const actions = { ...(await import("../../../actions-records")) };
const { Ticker } = await import("../../visuals");
const { RecordRow } = await import("../record-row");
const { RecordList } = await import("../record-list");

const TODAY = "2026-10-14";
const ACCOUNTS = [
  { id: 1, name: "國泰", kind: "deposit" as const, active: true, startDate: "2026-01-05" },
  { id: 2, name: "郵局", kind: "deposit" as const, active: true },
  { id: 9, name: "舊帳戶", kind: "deposit" as const, active: false },
  { id: 3, name: "國泰信用卡", kind: "credit" as const, active: true },
  { id: 4, name: "臺銀證券", kind: "investment" as const, active: true, startDate: "2026-03-02" },
];
const CATEGORIES = [
  { id: 11, name: "餐飲", kind: "expense" as const },
  { id: 21, name: "薪水", kind: "income" as const },
];
let nextId = 100;
const record = (fields: Partial<RecordItem>): RecordItem => ({
  id: nextId++,
  kind: "expense",
  accountId: 1,
  accountName: "國泰",
  counterAccountId: null,
  counterAccountName: null,
  categoryId: 11,
  categoryName: "餐飲",
  amount: 120,
  date: TODAY,
  settleDate: null,
  note: "午餐",
  recurring: false,
  recurringName: null,
  shares: null,
  holdingSymbol: null,
  cardBillId: null,
  refundOfId: null,
  refunded: false,
  backToPending: false,
  categoryIcon: "utensils",
  ...fields,
});
const LUNCH = record({ id: 70 });
const SALARY = record({ kind: "income", categoryId: 21, categoryName: "薪水", amount: 43000, date: "2026-10-05", note: null, recurring: true, recurringName: "薪水" });
const TRANSFER = record({ kind: "transfer", counterAccountId: 2, counterAccountName: "郵局", categoryId: null, categoryName: null, amount: 2500, date: "2026-10-05", note: "發薪分配" });
const ADJUST = record({ kind: "adjust", accountId: 2, accountName: "郵局", categoryId: null, categoryName: null, amount: -350, date: "2026-10-03", note: null });
const BUY = record({ id: 80, kind: "transfer", counterAccountId: 4, counterAccountName: "臺銀證券", categoryId: null, categoryName: null, amount: 1000, date: "2026-10-08", note: "買進 006208 8 股", shares: 8, holdingSymbol: "006208", recurring: true, recurringName: "006208 定期定額" });

/** 表格裡的一列 dayRows 有給時是那一天的第一列 */
const row = (item: RecordItem, dayRows?: number) => render(createElement("table", null, createElement("tbody", null, createElement(RecordRow, { record: item, accounts: ACCOUNTS, categories: CATEGORIES, today: TODAY, dayRows }))));
/** 名稱那一格是打開修改視窗的按鈕 報讀器先念修改 */
const rowButton = (markup: string) => markup.match(/<button[^>]*aria-haspopup="dialog"[^>]*>((?:(?!<\/button>)[\s\S])*)<\/button>/)?.[1];
/** 一列照欄的順序每一格的字 最後一格是 ⋮ 不比 */
const cellsOf = (markup: string) => [...markup.matchAll(/<(td|th)\b[^>]*>([\s\S]*?)<\/\1>/g)].map((m) => textOf(m[2], { spaced: true }).trim()).slice(0, -1);
/** 寫著這個金額的每一處的 class 寬螢幕是金額那一格 手機寫在名稱右邊 */
const amountClasses = (markup: string, amount: string) => [...markup.matchAll(new RegExp(`<(?:td|span) class="([^"]*)">${escapeRegExp(amount)}</(?:td|span)>`, "g"))].map((m) => m[1]);
const hiddenValue = (markup: string, name: string) => markup.match(new RegExp(`<input type="hidden" name="${name}" value="([^"]*)"`))?.[1];
/** 選單裡的刪除鈕 也就是 ActionButton 收到的 props */
const deleteButton = () => vi.mocked(ActionButton).mock.calls.find(([props]) => String(props.className).includes("menu-item-danger"))![0];

beforeEach(() => {
  vi.mocked(dialog.useDialogForm).mockClear();
  vi.mocked(ActionButton).mockClear();
  vi.mocked(actions.deleteTransactionAction).mockReset();
  vi.mocked(dialog.Dialog).mockImplementation(({ children }) => createElement(Fragment, null, children));
});

describe("紀錄的一列", () => {
  it("一列照欄各一格：分類（圖示加名稱）、名稱與備註、帳戶、帶 - 的金額；修改是名稱那一格的按鈕，報讀器先念「修改」", () => {
    const markup = row(LUNCH);

    expect(cellsOf(markup)).toEqual(["餐飲", "修改： 午餐 -$120 今天 餐飲 國泰", "國泰", "-$120"]);
    expect(textOf(rowButton(markup) ?? "")).toBe("修改：午餐");
  });

  it("手機一列兩行：第一行名稱與金額，第二行寫日期、分類與帳戶（站長要的：分類在第二行看得到），今天的寫「今天」", () => {
    expect(cellsOf(row(SALARY))[1]).toBe("修改： 薪水 固定收支 +$43,000 10/5（一） 薪水 國泰");
    expect(cellsOf(row(LUNCH))[1]).toBe("修改： 午餐 -$120 今天 餐飲 國泰");
  });

  it("收入帶 + 是紅的、支出帶 - 是綠的（紅漲綠跌，寬螢幕與手機都是）；轉帳不帶符號也不上色", () => {
    const income = amountClasses(row(SALARY), "+$43,000");
    const expense = amountClasses(row(LUNCH), "-$120");
    const transfer = amountClasses(row(TRANSFER), "$2,500");

    expect([income.length, expense.length, transfer.length]).toEqual([2, 2, 2]);
    expect(income.every((names) => /\bfin-up\b/.test(names))).toBe(true);
    expect(expense.every((names) => /\bfin-down\b/.test(names))).toBe(true);
    expect(transfer.some((names) => /\bfin-(up|down)\b/.test(names))).toBe(false);
  });

  it("固定收支記的寫規則的名稱（跟名稱重複時寫固定收支），是一般文字不是標籤", () => {
    const markup = row(SALARY);

    const [category, , account, amount] = cellsOf(markup);

    expect([category, account, amount]).toEqual(["薪水", "國泰", "+$43,000"]);
    expect(textOf(rowButton(markup) ?? "", { spaced: true }).trim()).toBe("修改： 薪水 固定收支");
    expect(textOf(rowButton(row({ ...SALARY, note: "十月", recurringName: "主業薪水" })) ?? "", { spaced: true }).trim()).toBe("修改： 十月 主業薪水");
    expect(markup).not.toContain('class="chip');
  });

  it("轉帳：帳戶欄寫兩個帳戶（國泰 → 郵局），名稱是備註，金額不帶符號", () => {
    expect(cellsOf(row(TRANSFER))).toEqual(["轉帳", "修改： 發薪分配 $2,500 10/5（一） 轉帳 國泰 → 郵局", "國泰 → 郵局", "$2,500"]);
  });

  it("1280 寬時轉帳的帳戶被刪節號吃掉、看不出繳的是哪張卡（整合驗證時發生過）：帳戶欄不截斷，兩個帳戶各自一段，放不下時箭頭後的帳戶換到下一行", () => {
    const cell = row(TRANSFER).match(/<td class="fin-records-account">([\s\S]*?)<\/td>/)?.[1] ?? "";
    const truncating = stylesheetRules()
      .filter((rule) => rule.selectors.some((selector) => selector.includes("fin-records-account")))
      .filter((rule) => /\btruncate\b|text-overflow\s*:\s*ellipsis|white-space\s*:\s*nowrap/.test(rule.body));

    expect([...cell.matchAll(/<span[^>]*>([^<]*)<\/span>/g)].map((m) => m[1])).toEqual(["國泰", "→ 郵局"]);
    expect(truncating.map((rule) => rule.selectors.join(", "))).toEqual([]);
  });

  it("修改的視窗：帶入這筆紀錄、送到 updateTransactionAction", () => {
    const markup = row(LUNCH);

    expect(markup).toMatch(/<input type="hidden" name="id" value="70"/);
    expect(vi.mocked(dialog.useDialogForm).mock.calls.map(([action]) => action)).toEqual([actions.updateTransactionAction]);
  });

  it("修改舊紀錄：選項只多列它自己停用了的帳戶，其他停用的不列", () => {
    expect(row(record({ accountId: 9, accountName: "舊帳戶" }))).toContain("舊帳戶（已停用）");
    expect(row(LUNCH)).not.toContain("舊帳戶");
  });

  it("修改舊紀錄：記在證券帳戶的支出照樣選得到原本的帳戶；一般的支出不列證券帳戶（收支只有銀行帳戶與信用卡）", () => {
    const options = (markup: string) => [...selectOf(markup, "accountId").matchAll(/<option[^>]*>([^<]*)<\/option>/g)].map((m) => m[1]);

    expect(selectedOption(row(record({ accountId: 4, accountName: "臺銀證券" })), "accountId")).toBe("臺銀證券");
    expect(options(row(LUNCH))).toEqual(["國泰", "郵局"]);
  });

  it("調整：不能修改（名稱不是按鈕），選單裡說明可以刪除後再更新一次", () => {
    const markup = row(ADJUST);

    expect(textOf(markup)).toContain("調整");
    expect(rowButton(markup)).toBeUndefined();
    expect(textOf(markup)).toContain("更新餘額的調整不能修改");
    expect(dialog.useDialogForm).not.toHaveBeenCalled();
  });

  it("信用卡的調整：叫「調整未繳」，金額照未繳的方向寫（餘額 +480 是未繳 -$480，不會讀成欠更多）", () => {
    const text = textOf(row(record({ kind: "adjust", accountId: 3, accountName: "國泰信用卡", categoryId: null, categoryName: null, amount: 480, note: null })));

    expect(text).toContain("調整未繳");
    expect(text).toContain("-$480");
  });

  it("刪除收在 ⋮ 選單：先確認（寫出日期、名稱與金額，括號不疊在一起），送到 deleteTransactionAction", () => {
    const markup = row(LUNCH);

    expect(markup).toMatch(/data-menu="「餐飲」-\$120 的選項"/);
    expect(markup).toMatch(/<input type="hidden" name="id" value="70"\/><button type="submit" class="menu-item menu-item-danger">/);
    expect(textOf(markup)).toContain("刪除這筆紀錄");
    expect(deleteButton().confirmMessage).toBe("確定刪除 10 月 14 日（三）的「餐飲 -$120」？刪除後無法復原。");
  });

  it("刪除：送到 deleteTransactionAction，結果用提示視窗（伺服器沒給訊息時寫出刪了哪一筆）", () => {
    row(LUNCH);

    expect(deleteButton().action).toBe(actions.deleteTransactionAction);
    expect(deleteButton().fields).toEqual({ id: 70 });
    expect(deleteButton().successMessage).toBe("已刪除：餐飲 -$120");
  });
});

describe("買賣持股的紀錄", () => {
  it("一列：分類欄寫買進，名稱寫「買進 006208 8 股」（代號跟投資頁一樣是代號的樣子）與定期定額的名稱，帳戶欄寫從哪個帳戶到哪個帳戶", () => {
    vi.mocked(Ticker).mockClear();
    const markup = row(BUY);

    expect(cellsOf(markup)).toEqual(["買進", "修改： 買進 006208 8 股 006208 定期定額 $1,000 10/8（四） 買進 國泰 → 臺銀證券", "國泰 → 臺銀證券", "$1,000"]);
    expect(vi.mocked(Ticker).mock.calls.map(([props]) => props.symbol)).toEqual(["006208"]);
  });

  it("分類欄的圖示：收支用分類選的圖示，轉帳、調整、買賣各有固定的圖示（四種都不一樣）", () => {
    const iconOf = (item: RecordItem) => row(item).match(/\/icons\/ui\/([\w-]+)\.svg/)?.[1];
    const icons = [TRANSFER, ADJUST, BUY].map(iconOf);

    expect(iconOf(LUNCH)).toBe("utensils");
    expect(new Set([...icons, iconOf(LUNCH)]).size).toBe(4);
    expect(icons.every(Boolean)).toBe(true);
  });

  it("修改的視窗只有日期、交割日與備註；金額、帳戶與類型原樣送回 updateTransactionAction（伺服器擋下其他改動）", () => {
    const markup = row(BUY);

    expect(fieldNames(markup)).toEqual(["accountId", "amount", "categoryId", "counterAccountId", "date", "id", "kind", "note", "settleDate"]);
    expect(markup).not.toMatch(/<input(?![^>]*type="hidden")[^>]*name="(amount|accountId|counterAccountId|kind)"/);
    expect(markup).not.toMatch(/<select[^>]*name=/);
    expect([hiddenValue(markup, "id"), hiddenValue(markup, "kind"), hiddenValue(markup, "accountId"), hiddenValue(markup, "counterAccountId"), hiddenValue(markup, "amount")]).toEqual(["80", "transfer", "1", "4", "1000"]);
    expect(markup).toMatch(/<input type="date"[^>]*name="date" value="2026-10-08"/);
    // 定期定額的舊紀錄沒有扣款日 照成交日的前一個營業日帶出來
    expect(markup).toMatch(/<input[^>]*type="date"[^>]*name="settleDate" value="2026-10-07"/);
    expect(vi.mocked(dialog.useDialogForm).mock.calls.map(([action]) => action)).toEqual([actions.updateTransactionAction]);
  });

  it("自己買的（不是定期定額）舊紀錄沒有交割日_照 T+2 帶出來（10/09 國慶補假_10/13），扣款日不能早於成交日；定期定額的最早可以選成交前 14 天", () => {
    const markup = row({ ...BUY, recurring: false, recurringName: null });

    expect(markup).toMatch(/<input[^>]*type="date"[^>]*name="settleDate" value="2026-10-13"/);
    expect(markup.match(/<input[^>]*name="settleDate"[^>]*>/)?.[0]).toContain('min="2026-10-08"');
    expect(row(BUY).match(/<input[^>]*name="settleDate"[^>]*>/)?.[0]).toContain('min="2026-09-24"');
  });

  it("規則刪掉後的定期定額買進（存的扣款日早於成交日）_照樣可以選早於成交日", () => {
    const markup = row({ ...BUY, recurring: false, recurringName: null, settleDate: "2026-10-07" });

    expect(markup.match(/<input[^>]*name="settleDate"[^>]*>/)?.[0]).toContain('min="2026-09-24"');
  });

  it("存過的交割日（照券商改成 10/14）_修改時帶出存的", () => {
    expect(row({ ...BUY, settleDate: "2026-10-14" })).toMatch(/<input[^>]*type="date"[^>]*name="settleDate" value="2026-10-14"/);
  });

  it("日期可以早於帳戶開始記帳的那天（那些紀錄不算進餘額），不能是未來", () => {
    const date = row(BUY).match(/<input type="date"[^>]*>/)?.[0] ?? "";

    expect(date).toContain('min="2000-01-01"');
    expect(date).toContain(`max="${TODAY}"`);
  });

  it("刪除的確認說明持股會跟著還原", () => {
    row(BUY);

    expect(deleteButton().confirmMessage).toBe("確定刪除 10 月 8 日（四）的「買進 006208 8 股 $1,000」？持股的股數和成本會跟著還原。");
  });

  it("有退款的定期定額_刪除的確認也說退款會一起刪", () => {
    row({ ...BUY, refunded: true });

    expect(deleteButton().confirmMessage).toBe("確定刪除 10 月 8 日（四）的「買進 006208 8 股 $1,000」？持股的股數和成本會跟著還原，多扣的退款會一起刪除。");
  });
});

describe("定期定額多扣的退款", () => {
  const REFUND = record({ id: 81, kind: "transfer", accountId: 4, accountName: "臺銀證券", counterAccountId: 1, counterAccountName: "國泰", categoryId: null, categoryName: null, amount: 84, date: "2026-10-08", settleDate: "2026-10-13", note: null, holdingSymbol: "006208", refundOfId: 80 });

  it("一列：分類欄寫退款，名稱寫「定期定額退款 006208」（代號跟投資頁一樣），帳戶欄寫從證券帳戶退回哪個帳戶", () => {
    vi.mocked(Ticker).mockClear();
    const cells = cellsOf(row(REFUND));

    expect([cells[0], cells[2], cells[3]]).toEqual(["退款", "臺銀證券 → 國泰", "$84"]);
    expect(cells[1]).toContain("定期定額退款 006208");
    expect(vi.mocked(Ticker).mock.calls.map(([props]) => props.symbol)).toEqual(["006208"]);
  });

  it("修改的視窗只有退款日與備註：退款日帶出存的、不能早於成交日、最晚成交後 14 天；金額、帳戶、類型與日期原樣送回", () => {
    const markup = row(REFUND);
    const refundDate = markup.match(/<input[^>]*name="settleDate"[^>]*>/)?.[0] ?? "";

    expect(fieldNames(markup)).toEqual(["accountId", "amount", "categoryId", "counterAccountId", "date", "id", "kind", "note", "settleDate"]);
    expect(markup).not.toMatch(/<input(?![^>]*type="hidden")[^>]*name="(amount|accountId|counterAccountId|kind|date)"/);
    expect([hiddenValue(markup, "id"), hiddenValue(markup, "accountId"), hiddenValue(markup, "counterAccountId"), hiddenValue(markup, "amount"), hiddenValue(markup, "date")]).toEqual(["81", "4", "1", "84", "2026-10-08"]);
    expect(refundDate).toContain('value="2026-10-13"');
    expect(refundDate).toContain('min="2026-10-08"');
    expect(refundDate).toContain('max="2026-10-22"');
    expect(markup).toContain("退款日");
  });
});

describe("填帳單時補的紀錄", () => {
  const UNRECORDED = record({ id: 90, accountId: 3, accountName: "國泰信用卡", categoryId: null, categoryName: null, amount: 520, date: "2026-10-05", note: "未記錄的刷卡（帳單差額）", cardBillId: 4 });
  const BILL_ADJUST = record({ id: 91, kind: "adjust", accountId: 3, accountName: "國泰信用卡", categoryId: null, categoryName: null, amount: 300, date: "2026-10-05", note: "帳單差額", cardBillId: 4 });

  it("補的刷卡只能改分類和備註：金額、日期與帳戶原樣送回 updateTransactionAction（伺服器擋下其他改動）", () => {
    const markup = row(UNRECORDED);

    expect(fieldNames(markup)).toEqual(["accountId", "amount", "categoryId", "counterAccountId", "date", "id", "kind", "note"]);
    expect(markup).not.toMatch(/<input(?![^>]*type="(?:hidden|radio)")[^>]*name="(amount|date|accountId)"/);
    expect([hiddenValue(markup, "id"), hiddenValue(markup, "kind"), hiddenValue(markup, "accountId"), hiddenValue(markup, "amount"), hiddenValue(markup, "date")]).toEqual(["90", "expense", "3", "520", "2026-10-05"]);
    expect(vi.mocked(dialog.useDialogForm).mock.calls.map(([action]) => action)).toEqual([actions.updateTransactionAction]);
  });

  it("刪掉補的那一筆＝撤銷這張帳單：確認訊息照實說，總覽會再請你填帳單", () => {
    row(UNRECORDED);

    expect(deleteButton().confirmMessage).toContain("這張帳單會一起撤銷");
    expect(deleteButton().confirmMessage).not.toContain("無法復原");
  });

  it("帳單比紀錄少時補的調整不能修改，選單裡說明要重填帳單（不是更新餘額）", () => {
    const markup = row(BILL_ADJUST);

    expect(rowButton(markup)).toBeUndefined();
    expect(textOf(markup)).toContain("重填這一期的帳單");
    expect(textOf(markup)).not.toContain("更新餘額");
  });
});

describe("從待處理確認來的紀錄", () => {
  it("刪掉後那一期會回到總覽的「這個月要做的事」：確認訊息照實說，不說無法復原", () => {
    row({ ...SALARY, backToPending: true });

    expect(deleteButton().confirmMessage).toContain("這一期會回到總覽的「這個月要做的事」");
    expect(deleteButton().confirmMessage).not.toContain("無法復原");
  });

  it("定期定額買進的那一期：持股還原，那一期也回到待處理", () => {
    row({ ...BUY, backToPending: true });

    expect(deleteButton().confirmMessage).toContain("持股的股數和成本會跟著還原");
    expect(deleteButton().confirmMessage).toContain("這一期會回到總覽的「這個月要做的事」");
  });
});

describe("紀錄清單", () => {
  const MONTH_SWITCHER = createElement("nav", { "aria-label": "切換月份" }, "月份");
  const list = (records: RecordItem[], links: { initialAccount?: string; initialCategory?: string } = {}) =>
    render(createElement(RecordList, { records, accounts: ACCOUNTS, categories: CATEGORIES, today: TODAY, monthSwitcher: MONTH_SWITCHER, monthLabel: "本月", ...links }));
  const selected = (markup: string, label: string) => markup.match(new RegExp(`<select aria-label="${label}"[^>]*>[\\s\\S]*?</select>`))?.[0].match(/<option[^>]*selected=""[^>]*>([^<]*)</)?.[1];

  it("工具列是月份切換與篩選；紀錄是一張表，表頭依序是日期、分類、名稱與備註、帳戶、金額（報讀器每一格都對得到欄名）", () => {
    const markup = list([LUNCH, BUY, SALARY, TRANSFER, ADJUST]);
    const headers = [...markup.matchAll(/<th scope="col"[^>]*>([\s\S]*?)<\/th>/g)].map((m) => textOf(m[1]));

    expect(markup.indexOf('aria-label="切換月份"')).toBeLessThan(markup.indexOf('aria-label="篩選紀錄"'));
    expect(markup).toMatch(/<table[^>]*><caption[^>]*>本月的紀錄<\/caption><thead>/);
    expect(headers).toEqual(["日期", "分類", "名稱與備註", "帳戶", "金額", "選項"]);
  });

  it("一天一組、新的在前；同一天只在第一列寫日期（那一組的列標題，跨那天的每一列），今天那一組標「今天」", () => {
    const markup = list([LUNCH, BUY, SALARY, TRANSFER, ADJUST]);
    const days = [...markup.matchAll(/<tbody[^>]*>([\s\S]*?)<\/tbody>/g)].map((m) => ({
      rows: m[1].match(/<tr\b/g)?.length,
      headers: [...m[1].matchAll(/<th scope="rowgroup" rowSpan="(\d+)"[^>]*>([\s\S]*?)<\/th>/gi)].map((h) => [textOf(h[2], { spaced: true }).trim(), Number(h[1])]),
    }));

    expect(days).toEqual([
      { rows: 1, headers: [["10/14（三） 今天", 1]] },
      { rows: 1, headers: [["10/8（四）", 1]] },
      { rows: 2, headers: [["10/5（一）", 2]] },
      { rows: 1, headers: [["10/3（六）", 1]] },
    ]);
  });

  it("篩選：帳戶（停用的也列，標出來）、分類（依支出收入分組，還有未分類）、類型（含調整）", () => {
    const markup = list([LUNCH]);

    expect(markup).toMatch(/<select aria-label="帳戶"[\s\S]*舊帳戶（已停用）/);
    expect(markup).toMatch(/<optgroup label="支出"><option value="11">餐飲<\/option><\/optgroup><optgroup label="收入"><option value="21">薪水<\/option><\/optgroup><option value="uncategorized">未分類<\/option>/);
    expect(markup).toMatch(/<select aria-label="類型"[\s\S]*調整/);
  });

  it("帳戶選單照存款、投資、信用卡分組（站長要的：跟分類一樣縮排），停用的留在自己那一組；沒有的種類不列", () => {
    expect(list([LUNCH])).toMatch(
      /<optgroup label="存款"><option value="1">國泰<\/option><option value="2">郵局<\/option><option value="9">舊帳戶（已停用）<\/option><\/optgroup><optgroup label="投資"><option value="4">臺銀證券<\/option><\/optgroup><optgroup label="信用卡"><option value="3">國泰信用卡<\/option><\/optgroup><\/select>/,
    );

    const depositsOnly = render(createElement(RecordList, { records: [LUNCH], accounts: ACCOUNTS.filter((account) => account.kind === "deposit"), categories: CATEGORIES, today: TODAY, monthSwitcher: MONTH_SWITCHER, monthLabel: "本月" }));
    expect(depositsOnly).toContain('<optgroup label="存款">');
    expect(depositsOnly).not.toMatch(/<optgroup label="(投資|信用卡)">/);
  });

  it("從帳戶頁的卡片連過來（?account=）：一開始就篩選那個帳戶，轉入與轉出都算", () => {
    const markup = list([LUNCH, BUY, TRANSFER, ADJUST], { initialAccount: "2" });

    expect(selected(markup, "帳戶")).toBe("郵局");
    expect(textOf(markup)).toContain("篩選後 2 筆（共 4 筆）");
    expect(textOf(markup)).not.toContain("午餐");
  });

  it("從總覽點本月支出的一個分類連過來（?category=）：一開始就篩選那個分類", () => {
    const markup = list([LUNCH, SALARY, TRANSFER], { initialCategory: "21" });

    expect(selected(markup, "分類")).toBe("薪水");
    expect(textOf(markup)).toContain("篩選後 1 筆（共 3 筆）");
    expect(textOf(markup)).not.toContain("午餐");
  });

  it("未分類連過來：篩選未分類", () => {
    const UNSORTED = record({ categoryId: null, categoryName: null, note: "高鐵票" });

    const markup = list([LUNCH, UNSORTED], { initialCategory: "uncategorized" });

    expect(selected(markup, "分類")).toBe("未分類");
    expect(textOf(markup)).toContain("高鐵票");
    expect(textOf(markup)).not.toContain("午餐");
  });

  it("下面一行寫收入與支出的合計：只算收入與支出（轉帳、買賣與調整不算），篩選後跟著篩選結果", () => {
    const totalsOf = (markup: string) => [...markup.matchAll(/<dt[^>]*>(.*?)<\/dt><dd[^>]*>(.*?)<\/dd>/g)].map((m) => [textOf(m[1]), textOf(m[2])]);
    const filtered = list([LUNCH, SALARY], { initialCategory: "11" });

    expect(totalsOf(list([LUNCH, BUY, SALARY, TRANSFER, ADJUST]))).toEqual([
      ["收入", "$43,000"],
      ["支出", "$120"],
    ]);
    expect(totalsOf(filtered)).toEqual([
      ["收入", "$0"],
      ["支出", "$120"],
    ]);
    expect(textOf(filtered)).toContain("篩選後 1 筆（共 2 筆）");
  });

  it("這個月沒有紀錄：寫一行字，沒有篩選與合計，月份切換還在", () => {
    const markup = list([]);

    expect(textOf(markup)).toContain("本月還沒有紀錄。");
    expect(markup).toContain('aria-label="切換月份"');
    expect(markup).not.toContain('aria-label="篩選紀錄"');
    expect(textOf(markup)).not.toContain("收入$");
  });

  it("超寬螢幕的側欄寫這個月的合計與各分類的支出，不跟著篩選；正在篩選的分類標成按下", () => {
    const expenses = [
      { key: "category:11", name: "餐飲", spent: 120, budget: 6000, barPercent: 2, over: 0, category: "11", href: "/savings/records?category=11" },
      { key: "uncategorized", name: "未分類", spent: 30, budget: null, barPercent: null, over: 0, category: "uncategorized", href: "/savings/records?category=uncategorized" },
    ];
    const markup = render(
      createElement(RecordList, { records: [LUNCH, SALARY], accounts: ACCOUNTS, categories: CATEGORIES, today: TODAY, monthSwitcher: MONTH_SWITCHER, monthLabel: "本月", month: { totals: { income: 43000, expense: 150, saved: 42850 }, expenses }, initialCategory: "11" }),
    );
    const panel = markup.slice(markup.indexOf('aria-labelledby="savings-month-panel"'));

    expect(textOf(panel)).toContain("收入$43,000支出$150存下$42,850");
    expect(panel).toMatch(/<button type="button" aria-pressed="true"[^>]*>(?:(?!<\/button>).)*餐飲/);
    expect(panel).toMatch(/<button type="button" aria-pressed="false"[^>]*>(?:(?!<\/button>).)*未分類/);
  });

  it("這個月花的比賺的多_寫「多花」多少，不寫負的存下", () => {
    const markup = render(
      createElement(RecordList, { records: [LUNCH], accounts: ACCOUNTS, categories: CATEGORIES, today: TODAY, monthSwitcher: MONTH_SWITCHER, monthLabel: "本月", month: { totals: { income: 3000, expense: 12110, saved: -9110 }, expenses: [] } }),
    );

    expect(textOf(markup)).toContain("多花$9,110");
  });

  it("刪掉一筆後那一列不見：焦點交給清單的外框（刪掉最後一筆、清單換成空狀態時外框還在）", () => {
    for (const records of [[LUNCH], []]) expect(list(records)).toMatch(/^<div data-focus-frame="" tabindex="-1" class="stack">/);
  });
});
