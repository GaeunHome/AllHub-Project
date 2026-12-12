import { Fragment, createElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { menuOf, outsideMenus } from "@/dev/more-menu-stub";
import { buttonsOf, escapeRegExp, markup as render, textOf, withoutScripts } from "@/dev/test-helpers";
import { accountRow, ruleRow } from "../../../../dev/fixtures";
import type { AccountBalance } from "../../../../lib/ledger";
import type { PendingRuleRow } from "../../../../lib/pending";
import type { RecurringPreset } from "../../../paths";
import type { RecurringFilter } from "../../../recurring-view";

// 視窗與選單關著時不算繪內容 換成直接算繪才看得到表單與選單裡的按鈕
vi.mock("@/core/ui/dialog", { spy: true });
vi.mock("@/core/ui/more-menu", () => import("@/dev/more-menu-stub"));
// 略過與刪除 要看交給它的確認訊息
vi.mock("@/core/ui/action-button", { spy: true });
// 真的 hook 要有路由才能算繪 這裡換成只記下要不要打開
vi.mock("../../settings/open-from-link", () => ({ useOpenFromLink: vi.fn(), useLinkedTrigger: vi.fn((dialog: { triggerProps: unknown }) => dialog.triggerProps) }));
vi.mock("../../../actions", () => ({ updateAllocationAction: vi.fn() }));
vi.mock("../../../actions-records", () => ({ allocateSalaryAction: vi.fn() }));
vi.mock("../../../actions-recurring", () => ({ createRecurringAction: vi.fn(), updateRecurringAction: vi.fn(), setRecurringActiveAction: vi.fn(), deleteRecurringAction: vi.fn(), skipOccurrenceAction: vi.fn(), confirmOccurrenceAction: vi.fn() }));

const dialog = await import("@/core/ui/dialog");
const { ActionButton } = await import("@/core/ui/action-button");
const actions = { ...(await import("../../../actions")), ...(await import("../../../actions-records")), ...(await import("../../../actions-recurring")) };
const { useLinkedTrigger } = await import("../../settings/open-from-link");
const { recurringPageView } = await import("../../../recurring-view");
const { RegularBuyList } = await import("../regular-buy-list");
const { RecurringTable } = await import("../recurring-table");

// 今天是 2026-10-16 星期五
const TODAY = "2026-10-16";
const ACCOUNTS = [
  accountRow({ id: 1, name: "生活費帳戶", kind: "deposit" }),
  accountRow({ id: 2, name: "台銀", kind: "deposit", monthlyPlan: 5000 }),
  accountRow({ id: 3, name: "緊急預備金 A", kind: "deposit", monthlyPlan: 2000, targetAmount: 10000 }),
  accountRow({ id: 6, name: "臺銀證券", kind: "investment" }),
];
const balance = (amount: number): AccountBalance => ({ balance: amount, cost: null, profit: null, owed: null });
const BALANCES = new Map([
  [1, balance(20000)],
  [2, balance(3000)],
  [3, balance(8500)],
  [6, balance(0)],
]);
const CATEGORIES = [
  { id: 11, name: "房租", kind: "expense" as const, monthlyBudget: null, icon: "house" },
  { id: 21, name: "薪水", kind: "income" as const, monthlyBudget: null, icon: "briefcase" },
];
const HOLDINGS = [{ id: 50, accountId: 6, symbol: "006208", name: "富邦台灣50", shares: 238, cost: 24000, sortOrder: 0 }];

// 預設是 8/1 建立 每月 20 日要確認的房租
const rule = (id: number, fields: Partial<PendingRuleRow>): PendingRuleRow => ruleRow({ id, categoryId: 11, ...fields });
// 10/10 是週六 10/9 放假 提前到 10/8 已經過了
const SALARY = rule(30, { kind: "income", name: "薪水", categoryId: 21, amount: 52000, dayOfMonth: 10, holidayRule: "before", allocate: true });
const REGULAR = rule(31, { kind: "transfer", accountId: 2, counterAccountId: 6, categoryId: null, holdingId: 50, amount: 5000, dayOfMonth: 5, holidayRule: "after" });
// 10/20 還有 4 天
const RENT = rule(32, { name: "房租" });
const NETFLIX = rule(34, { name: "Netflix", mode: "auto", amount: 390, dayOfMonth: 12, lastPostedMonth: "2026-10-01" });
const GYM = rule(35, { name: "健身房", active: false });
const SPOTIFY = rule(36, { name: "Spotify", subscription: true, mode: "auto", amount: 149, dayOfMonth: 12, lastPostedMonth: "2026-10-01" });
// 年繳 2027 年 1 月扣
const ICLOUD = rule(37, { name: "iCloud", subscription: true, mode: "auto", amount: 1200, intervalMonths: 12, startMonth: "2027-01-01", dayOfMonth: 3 });

const viewOf = (rules: PendingRuleRow[]) => recurringPageView({ accounts: ACCOUNTS, rules, categories: CATEGORIES, holdings: HOLDINGS, quotes: null, balances: BALANCES, today: TODAY });

const menuItems = (markup: string, label: string) => buttonsOf(menuOf(markup, label));
const dialogActions = () => vi.mocked(dialog.useDialogForm).mock.calls.map(([action]) => action);
const confirms = () => vi.mocked(ActionButton).mock.calls.map(([props]) => props.confirmMessage);
const switchOf = (name: string) => vi.mocked(ActionButton).mock.calls.map(([props]) => props).find((props) => props.role === "switch" && props["aria-label"] === `啟用「${name}」`);

beforeEach(() => {
  vi.mocked(dialog.useDialogForm).mockClear();
  vi.mocked(ActionButton).mockClear();
  vi.mocked(useLinkedTrigger).mockClear();
  vi.mocked(dialog.Dialog).mockImplementation(({ children }) => createElement(Fragment, null, children));
});

describe("定期定額（投資頁與每月固定頁共用）", () => {
  const list = (props: Record<string, unknown> = {}) => {
    const view = viewOf([REGULAR]);
    return render(createElement(RegularBuyList, { items: view.regularBuys, form: view.form, ...props }));
  };

  it("每一列：代號、哪一檔、排程、從哪個帳戶扣、扣款金額；排程與扣款帳戶各一行", () => {
    const text = textOf(list(), { spaced: true });

    expect(text).toContain("006208");
    expect(text).toContain("富邦台灣50");
    expect(text).toContain("每月 5 日（遇假日延後） 從台銀扣");
    expect(text).toContain("$5,000");
  });

  it("到期時「確認」直接在列上，不用打開 ⋮；打開的是確認這一期的視窗", () => {
    const markup = list();

    expect(buttonsOf(outsideMenus(markup))).toContain("確認");
    expect(dialogActions()).toContain(actions.confirmOccurrenceAction);
  });

  it("⋮ 只放不常用的：修改、略過這一期（到期時）、刪除；停用是卡片上的開關", () => {
    expect(menuItems(list(), "「006208 定期定額」的選項")).toEqual(["修改", "略過這一期", "刪除"]);
    expect(switchOf("006208 定期定額")).toMatchObject({ action: actions.setRecurringActiveAction, fields: { id: 31, active: "false" } });
  });

  // 站長選的分區清單 新增改成標題列右邊的按鈕 不再用虛線的大格子
  it("新增在標題列右邊：畫面寫「新增」，報讀器念「新增定期定額」，排在清單前面", () => {
    const markup = list();
    const button = markup.match(/<button[^>]*aria-label="新增定期定額"[^>]*>([\s\S]*?)<\/button>/);

    expect(textOf(button?.[1] ?? "")).toBe("新增");
    expect(markup.indexOf('aria-label="新增定期定額"')).toBeLessThan(markup.indexOf("<li"));
  });

  it("新增定期定額不用選類型，直接選扣款帳戶與哪一檔", () => {
    const markup = list();

    expect(markup).not.toContain('role="group" aria-label="類型"');
    expect(markup).toMatch(/<select[^>]*name="holdingId"/);
    expect(dialogActions()).toContain(actions.createRecurringAction);
  });

  it("還沒有持股_不能新增，說明先新增持股；每月固定頁連到投資頁", () => {
    const view = viewOf([]);
    const markup = render(createElement(RegularBuyList, { items: [], form: { ...view.form, holdings: [] } }));

    expect(markup).not.toContain('aria-label="新增定期定額"');
    expect(textOf(markup)).toContain("先新增持股");
    expect(markup).toMatch(/<a [^>]*href="\/savings\/investments"/);
  });
});


describe("每月固定的總表（站長選的一張表加篩選）", () => {
  type TableProps = { initialFilter?: RecurringFilter; openAdd?: RecurringPreset | null; openEditId?: number | null };
  const table = (rules: PendingRuleRow[], props: TableProps = {}, view = viewOf(rules)) => render(createElement(RecurringTable, { view, initialFilter: "all", openAdd: null, openEditId: null, ...props }));
  /** 每一列點名稱修改的按鈕 照畫面上的順序 */
  const rowNames = (markup: string) =>
    buttonsOf(outsideMenus(markup))
      .filter((text) => text.startsWith("修改："))
      .map((text) => text.slice("修改：".length));
  /** 最下面的每月合計 */
  const footerOf = (markup: string) => textOf(withoutScripts(markup.slice(markup.lastIndexOf("每月合計"))), { spaced: true }).trim();
  /** 這個字的按鈕打開哪一個視窗 回傳視窗的標題 */
  const opensDialog = (markup: string, label: string) => {
    const attributes = [...markup.matchAll(/<button([^>]*)>((?:(?!<\/button>)[\s\S])*)<\/button>/g)].find(([, , inner]) => textOf(inner).trim() === label)?.[1] ?? "";
    const id = attributes.match(/aria-controls="([^"]*)"/)?.[1] ?? "";
    return markup.match(new RegExp(`data-dialog="${escapeRegExp(id)}" data-title="([^"]*)"`))?.[1];
  };
  const dialogOf = (markup: string, title: string) => markup.match(new RegExp(`data-title="${escapeRegExp(title)}">([\\s\\S]*?)</section>`))?.[1] ?? "";
  const linkedEnabled = () => vi.mocked(useLinkedTrigger).mock.calls.map(([, enabled]) => enabled);

  beforeEach(() => {
    // 視窗換成帶著 id 與標題的外框 看得出按鈕打開的是哪一個
    vi.mocked(dialog.Dialog).mockImplementation(({ id, title, children }) => createElement("section", { "data-dialog": id, "data-title": typeof title === "string" ? title : "" }, children));
  });

  describe("篩選", () => {
    it("全部：薪水、定期定額、訂閱、其他固定收支在同一張表，照這個順序；名稱下面寫是哪一種，名稱就是種類時不重複寫", () => {
      const markup = table([RENT, SPOTIFY, REGULAR, SALARY]);
      const text = textOf(markup, { spaced: true });

      expect(rowNames(markup)).toEqual(["薪水", "006208富邦台灣50", "Spotify", "房租"]);
      for (const [name, kind] of [
        ["富邦台灣50", "定期定額"],
        ["Spotify", "訂閱"],
        ["房租", "其他"],
      ])
        expect(text).toContain(`${name} ${kind}`);
      expect(text).toContain("薪水 入帳到生活費帳戶");
      expect(text).not.toContain("薪水 薪水");
    });

    // 整合後看到的 選了訂閱時每一列下面都寫訂閱 重複
    it("選了一種只剩那一種，那個分頁是按下去的；名稱下面不再寫種類", () => {
      const markup = table([RENT, SPOTIFY, REGULAR, SALARY], { initialFilter: "subscription" });
      const tabs = markup.match(/aria-label="篩選種類"[\s\S]*?<\/ul>/)?.[0] ?? "";

      expect(rowNames(markup)).toEqual(["Spotify"]);
      expect([...tabs.matchAll(/aria-pressed="true"[^>]*>([^<]*)/g)].map((m) => m[1])).toEqual(["訂閱"]);
      expect(textOf(markup, { spaced: true })).toContain("Spotify 生活費帳戶 每月 12 日");
    });

    it("分頁寫每一種有幾條，停用的也算", () => {
      const tabs = buttonsOf(table([RENT, GYM, SPOTIFY, ICLOUD, SALARY])).filter((text) => /^(全部|薪水|定期定額|訂閱|其他)\d+$/.test(text));

      expect(tabs).toEqual(["全部5", "薪水1", "定期定額0", "訂閱2", "其他2"]);
    });

    // 樣稿的到期欄大部分是空的 到期的按鈕併進週期與下一期那一欄
    it("表頭是名稱與種類、帳戶、週期與下一期、金額，沒有只放到期按鈕的一欄", () => {
      const markup = table([RENT]);
      const head = textOf(markup.slice(0, markup.indexOf("修改：")), { spaced: true });

      expect(head).toMatch(/名稱與種類 帳戶 週期與下一期 金額\s*$/);
    });
  });

  describe("最下面的每月合計", () => {
    const rules = [SALARY, REGULAR, SPOTIFY, RENT, GYM];

    it("全部：收入、支出、定期定額各一個，停用的不算", () => {
      // 支出是房租 15000 加 Spotify 149 健身房停用
      expect(footerOf(table(rules))).toBe("每月合計 收入 +$52,000 支出 $15,149 定期定額 $5,000");
    });

    it("跟著篩選：選了訂閱只算訂閱，選了薪水只算收入", () => {
      expect(footerOf(table(rules, { initialFilter: "subscription" }))).toBe("每月合計 支出 $149");
      expect(footerOf(table(rules, { initialFilter: "salary" }))).toBe("每月合計 收入 +$52,000");
    });

    it("不是每月一次的寫平均每月，合計照平均算；半年內的下一期跨到明年也只寫月日", () => {
      const markup = table([SPOTIFY, ICLOUD], { initialFilter: "subscription" });

      expect(textOf(markup, { spaced: true })).toContain("下一期 1/3 $1,200 平均每月 $100");
      expect(footerOf(markup)).toBe("每月合計 支出 $249");
    });
  });

  describe("新增跟著篩選", () => {
    it("全部：新增是選單，列出薪水、定期定額、訂閱、其他固定收支", () => {
      const markup = table([RENT]);

      expect(menuItems(markup, "新增固定收支")).toEqual(["薪水", "定期定額", "訂閱", "其他固定收支"]);
      for (const label of ["新增薪水", "新增定期定額", "新增訂閱", "新增其他固定收支"]) expect(buttonsOf(outsideMenus(markup))).not.toContain(label);
    });

    it("選了訂閱：新增直接是新增訂閱，打開的是新增訂閱的視窗", () => {
      const markup = table([RENT], { initialFilter: "subscription" });

      expect(menuOf(markup, "新增固定收支")).toBe("");
      expect(opensDialog(markup, "新增訂閱")).toBe("新增訂閱");
      expect(dialogOf(markup, "新增訂閱")).toMatch(/<input[^>]*name="subscription"[^>]*checked/);
    });

    it("選了其他：新增的是支出、收入、轉帳（薪水與定期定額另外新增）", () => {
      const markup = table([], { initialFilter: "other" });

      expect(opensDialog(markup, "新增其他固定收支")).toBe("新增固定收支");
      expect(textOf(dialogOf(markup, "新增固定收支").match(/<div role="group" aria-label="類型"[\s\S]*?<\/div>/)?.[0] ?? "")).toBe("支出收入轉帳");
    });

    it("選了定期定額但還沒有持股_沒有新增，說明先新增持股並連到投資頁；全部的選單也不列", () => {
      const view = { ...viewOf([]), form: { ...viewOf([]).form, holdings: [] } };
      const markup = table([], { initialFilter: "regular-buy" }, view);

      expect(buttonsOf(outsideMenus(markup))).not.toContain("新增定期定額");
      expect(textOf(markup)).toContain("先新增持股");
      expect(markup).toMatch(/<a [^>]*href="\/savings\/investments"/);
      expect(menuItems(table([], {}, view), "新增固定收支")).toEqual(["薪水", "訂閱", "其他固定收支"]);
    });

    it("網址的 add（總覽的開始設定連過來）_只打開那一種的新增", () => {
      table([], { initialFilter: "other", openAdd: "other" });

      // 順序是薪水 定期定額 訂閱 其他的新增
      expect(linkedEnabled()).toEqual([false, false, false, true]);
    });

    it("新增的分類膠囊畫各分類選的圖示，跟記一筆一樣（發生過全部都是預設的圖示）", () => {
      const chipIcon = (markup: string, id: number) => markup.match(new RegExp(`name="categoryId" value="${id}"[^>]*/><span[^>]*/icons/ui/([\\w-]+)\\.svg`))?.[1];

      expect(chipIcon(dialogOf(table([], { initialFilter: "other" }), "新增固定收支"), 11)).toBe("house");
    });
  });

  describe("每一列", () => {
    it("由左到右：名稱與種類、從哪個帳戶、排程與下一期、金額；自動記帳只在 i 圓圈寫一次，列上沒有按鈕", () => {
      const markup = table([NETFLIX]);
      const text = textOf(markup, { spaced: true });

      expect(text).toContain("Netflix 其他 生活費帳戶 每月 12 日 下一期 11/12 $390");
      expect(text).toContain("自動記一筆");
      expect(text).not.toContain("自動記帳");
      expect(buttonsOf(outsideMenus(markup)).filter((label) => label === "確認" || label === "略過")).toEqual([]);
    });

    it("到期時按鈕接在那一期的日期後面（不另外一欄），「確認」「略過」在列上，略過先確認", () => {
      const markup = table([RENT]);

      expect(textOf(markup, { spaced: true })).toContain("每月 20 日 10/20 到期 還有 4 天 確認 略過 $15,000");
      expect(vi.mocked(ActionButton).mock.calls.find(([props]) => props.fields.period === "2026-10")?.[0].confirmMessage).toBeTruthy();
    });

    it("排程遇假日的寫在括號裡，跟帳戶分開", () => {
      const shifted = rule(38, { name: "管理費", holidayRule: "after" });

      expect(textOf(table([shifted]), { spaced: true })).toContain("生活費帳戶 每月 20 日（遇假日延後）");
    });

    it("⋮：修改、刪除（刪除先確認，已經記好的紀錄會留著）", () => {
      const markup = table([NETFLIX]);

      expect(menuItems(markup, "「Netflix」的選項")).toEqual(["修改", "刪除"]);
      expect(confirms()).toContainEqual(expect.stringContaining("紀錄會留著"));
    });

    // 站長要的 停用收在 ⋮ 裡找不到 改成列上一眼看得到的開關
    it("啟用與停用是列上的開關，不在 ⋮ 裡：開著的按了送出停用", () => {
      const markup = table([NETFLIX]);

      expect(outsideMenus(markup)).toContain('aria-label="啟用「Netflix」"');
      expect(switchOf("Netflix")).toMatchObject({ action: actions.setRecurringActiveAction, fields: { id: 34, active: "false" }, "aria-checked": true });
    });

    it("停用的標「已停用」，開關是關的，按了恢復", () => {
      const markup = table([GYM]);

      expect(markup).toMatch(/<span class="chip">已停用<\/span>/);
      expect(switchOf("健身房")).toMatchObject({ action: actions.setRecurringActiveAction, fields: { id: 35, active: "true" }, "aria-checked": false });
      expect(menuItems(markup, "「健身房」的選項")).toEqual(["修改", "刪除"]);
    });

    it("點名稱就是修改；從別頁的修改連過來（edit=id）只打開那一條", () => {
      table([RENT, NETFLIX], { openEditId: 34 });

      // 前四個是新增 後面照列的順序 房租 10/20 Netflix 11/12
      expect(linkedEnabled()).toEqual([false, false, false, false, false, true]);
    });

    it("定期定額到期時「確認」在列上，略過在 ⋮", () => {
      const markup = table([REGULAR]);

      expect(buttonsOf(outsideMenus(markup))).toContain("確認");
      expect(menuItems(markup, "「006208 定期定額」的選項")).toEqual(["修改", "略過這一期", "刪除"]);
      expect(dialogActions()).toContain(actions.confirmOccurrenceAction);
    });
  });

  describe("薪水", () => {
    it("每條薪水寫入帳到哪個帳戶、發薪日（遇假日提前）與預計金額", () => {
      const text = textOf(table([SALARY]), { spaced: true });

      expect(text).toContain("入帳到生活費帳戶 每月 10 日（遇假日提前）");
      expect(text).toContain("+$52,000");
    });

    it("到期時「入帳並分配」接在那一期的日期後面，略過在 ⋮；打開的是發薪分配，帶著那一期", () => {
      const markup = table([SALARY]);

      expect(textOf(markup, { spaced: true })).toContain("10/8 到期 逾期 8 天 入帳並分配 +$52,000");
      expect(menuItems(markup, "「薪水」的選項")).toEqual(["修改", "略過這一期", "刪除"]);
      expect(markup).toMatch(/<input type="hidden" name="ruleId" value="30"/);
      expect(markup).toMatch(/<input type="hidden" name="period" value="2026-10"/);
      expect(dialogActions()).toContain(actions.allocateSalaryAction);
    });

    it("入帳後怎麼分配：每個帳戶轉多少（有目標的分到目標為止），剩下的留在入帳帳戶", () => {
      const text = textOf(table([SALARY]));

      // 緊急預備金 A 有 8500 離目標 10000 差 1500 留下 52000 減 5000 減 1500 是 45500
      expect(text).toContain("台銀$5,000");
      expect(text).toMatch(/緊急預備金 A[^$]*\$1,500/);
      expect(text).toContain("留在生活費帳戶$45,500");
    });

    it("分配的說明跟帳戶分開：帳戶是標籤，說明與金額是值（使用者說圓點間隔很醜）", () => {
      const markup = table([SALARY]);
      const split = markup.slice(markup.indexOf("入帳後怎麼分配"), markup.lastIndexOf("每月合計"));
      const facts = [...split.matchAll(/<dt[^>]*>(.*?)<\/dt><dd[^>]*>(.*?)<\/dd>/g)].map((m) => [textOf(m[1]), textOf(m[2], { spaced: true }).trim()]);

      expect(facts).toEqual([
        ["台銀", "$5,000"],
        ["緊急預備金 A", "離目標 $10,000 只差這些 $1,500"],
        ["留在生活費帳戶", "$45,500"],
      ]);
    });

    // 樣稿把修改分配放在分配旁邊 一眼看得出改的是這一排
    it("修改分配在薪水那一列下面，跟分配在一起；不在 ⋮ 裡", () => {
      const markup = table([SALARY]);

      expect(buttonsOf(outsideMenus(markup)).filter((label) => label === "修改分配")).toHaveLength(1);
      expect(markup.indexOf("留在生活費帳戶")).toBeLessThan(markup.indexOf("修改分配</button>"));
      expect(menuItems(markup, "「薪水」的選項")).not.toContain("修改分配");
    });

    it("修改分配：每個帳戶送 accountId、monthlyPlan:<id>、targetAmount:<id>，送到 updateAllocationAction；入帳帳戶不在裡面", () => {
      const form = dialogOf(table([SALARY]), "修改分配");
      const ids = [...form.matchAll(/<input type="hidden" name="accountId" value="(\d+)"/g)].map((m) => m[1]);

      expect(ids).toEqual(["2", "3"]);
      expect(form).toMatch(/name="monthlyPlan:2"[^>]*value="5000"|value="5000"[^>]*name="monthlyPlan:2"/);
      expect(form).toMatch(/name="targetAmount:3"[^>]*value="10000"|value="10000"[^>]*name="targetAmount:3"/);
      expect(dialogActions()).toContain(actions.updateAllocationAction);
    });

    it("只有信用卡（沒有能入帳的帳戶）_從開始設定的「設定薪水」連過來也不打開表單，入帳帳戶不會是空的選單", () => {
      const view = recurringPageView({ accounts: [accountRow({ id: 5, name: "國泰卡", kind: "credit" })], rules: [], categories: CATEGORIES, holdings: [], quotes: null, balances: new Map(), today: TODAY });
      const markup = table([], { initialFilter: "salary", openAdd: "salary" }, view);

      expect(linkedEnabled()).toEqual([false, false, false, false]);
      expect(buttonsOf(outsideMenus(markup))).not.toContain("新增薪水");
      expect(textOf(markup)).toContain("先新增銀行帳戶");
    });

    it("還沒有薪水_說明，新增直接打開已經選好薪水的表單", () => {
      const markup = table([], { initialFilter: "salary" });

      expect(textOf(markup)).toContain("設定發薪日與入帳帳戶後");
      expect(opensDialog(markup, "新增薪水")).toBe("設定薪水");
      expect(dialogOf(markup, "設定薪水")).toMatch(/<input type="hidden" name="allocate" value="on"/);
    });
  });
});
