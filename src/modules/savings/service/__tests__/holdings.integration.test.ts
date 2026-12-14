import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { insertTestUsers, logQueries, setupTestDb } from "@/dev/test-db";
import { savingsAccounts, savingsHoldings, savingsRecurring, savingsTransactions } from "../../data/schema";
import { savingsRows } from "../../dev/db-fixtures";
import { userError } from "../../dev/fixtures";
import type { Quote } from "../../lib/quotes";
import { addHolding, buyHolding, deleteHolding, listHoldings, sellHolding, splitHolding, updateHolding, type BuyFields, type QuoteLookup, type SellFields } from "../holdings";
import { accountBalances } from "../../lib/ledger";
import { listAccounts } from "../accounts";
import { accountDayFlows, accountMonthFlows, pendingSettlements, tradeDays, tradeRecords } from "../flows";
import { deleteTransaction, updateBalance, updateTransaction } from "../transactions";

const getDb = setupTestDb();
let me: string;
let other: string;

// 台北時間 2026-10-15 中午
const NOW = new Date("2026-10-15T04:00:00Z");
const CREATED = new Date("2026-08-01T04:00:00Z");

const HOLDING_NOT_FOUND = "找不到這一檔持股，可能已經刪除了";
const ACCOUNT_NOT_FOUND = "找不到這個帳戶，可能已經刪除了";

const { insertAccount, insertHolding, holdingOf, transactions } = savingsRows(getDb, () => me, { account: { createdAt: CREATED } });

beforeEach(async () => {
  [me, other] = await insertTestUsers(getDb());
});

/** 假的股價清單 代號在這裡面就找得到 */
function lookupOf(quotes: Quote[], complete = true) {
  return vi.fn<QuoteLookup>(async (symbol) => {
    const quote = quotes.find((candidate) => candidate.symbol === symbol);
    return quote ? { quote } : { quote: null, complete };
  });
}
const QUOTES: Quote[] = [
  { symbol: "006208", name: "富邦台50", closeCents: 25_870, date: "2026-10-14", market: "twse" },
  { symbol: "00679B", name: "元大美債20年", closeCents: 2505, date: "2026-10-14", market: "tpex" },
];

async function setup() {
  const bank = await insertAccount({ name: "台銀" });
  const broker = await insertAccount({ name: "臺銀證券", kind: "investment" });
  const etf = await insertHolding({ accountId: broker.id });
  return { bank, broker, etf };
}

const buy = (holdingId: number, fromAccountId: number, values: Partial<BuyFields> = {}): BuyFields => ({ holdingId: String(holdingId), fromAccountId: String(fromAccountId), shares: "19", amount: "4,916", date: "2026-10-05", settleDate: "", note: "", ...values });
const sell = (holdingId: number, toAccountId: number, values: Partial<SellFields> = {}): SellFields => ({ holdingId: String(holdingId), toAccountId: String(toAccountId), shares: "5", amount: "1,300", date: "2026-10-14", settleDate: "", note: "", ...values });

describe("addHolding（新增持股：照券商 App 的庫存頁填目前股數與總成本）", () => {
  it("名稱從股價清單抄、代號轉大寫、排在這個帳戶的最後面", async () => {
    const { broker } = await setup();

    const holding = await addHolding(me, { accountId: String(broker.id), symbol: " 00679b ", shares: "100", cost: "2,600" }, lookupOf(QUOTES));

    expect(holding).toMatchObject({ userId: me, accountId: broker.id, symbol: "00679B", name: "元大美債20年", shares: 100, cost: 2600, sortOrder: 1 });
    expect((await listHoldings(me)).map((h) => h.symbol)).toEqual(["006208", "00679B"]);
  });

  it("清單裡沒有這個代號_找不到這個代號；清單讀不到_股價清單暫時無法讀取；都不寫入", async () => {
    const { broker } = await setup();
    const fields = { accountId: String(broker.id), symbol: "9999", shares: "1", cost: "1" };

    expect(await userError(addHolding(me, fields, lookupOf(QUOTES)))).toBe("找不到這個代號：只支援台股上市櫃股票與 ETF");
    expect(await userError(addHolding(me, fields, lookupOf(QUOTES, false)))).toBe("股價清單暫時無法讀取，請稍後再試");
    expect(await listHoldings(me)).toHaveLength(1);
  });

  it("同一個帳戶同一個代號只能一筆；別的投資帳戶可以", async () => {
    const { broker } = await setup();
    const another = await insertAccount({ name: "元大證券", kind: "investment" });

    expect(await userError(addHolding(me, { accountId: String(broker.id), symbol: "006208", shares: "1", cost: "1" }, lookupOf(QUOTES)))).toBe("這個帳戶已經有 006208 了，要改股數請修改那一檔");
    expect(await addHolding(me, { accountId: String(another.id), symbol: "006208", shares: "1", cost: "1" }, lookupOf(QUOTES))).toMatchObject({ accountId: another.id, sortOrder: 0 });
  });

  it("只能放在自己的、啟用中的投資帳戶；別人的帳戶當作找不到，也不去查股價", async () => {
    const { bank } = await setup();
    const closed = await insertAccount({ name: "舊證券", kind: "investment", active: false });
    const theirs = await insertAccount({ name: "別人的證券", kind: "investment", userId: other });
    const lookup = lookupOf(QUOTES);

    expect(await userError(addHolding(me, { accountId: String(bank.id), symbol: "006208", shares: "1", cost: "1" }, lookup))).toBe("持股要放在投資帳戶");
    expect(await userError(addHolding(me, { accountId: String(closed.id), symbol: "006208", shares: "1", cost: "1" }, lookup))).toBe("這個帳戶已停用，請先恢復");
    expect(await userError(addHolding(me, { accountId: String(theirs.id), symbol: "006208", shares: "1", cost: "1" }, lookup))).toBe(ACCOUNT_NOT_FOUND);
    expect(lookup).not.toHaveBeenCalled();
    expect(await getDb().select().from(savingsHoldings).where(eq(savingsHoldings.userId, other))).toEqual([]);
  });
});

describe("updateHolding 與 deleteHolding", () => {
  it("修改直接改股數與總成本（對帳用），不產生紀錄", async () => {
    const { etf } = await setup();

    expect(await updateHolding(me, etf.id, { shares: "132", cost: "30,700" })).toMatchObject({ shares: 132, cost: 30_700 });
    expect(await transactions()).toEqual([]);
  });

  it("刪除持股_定期定額跟著刪，買賣紀錄留著（holding_id 改成 null）_回傳代號與名稱", async () => {
    const { bank, broker, etf } = await setup();
    const [rule] = await getDb()
      .insert(savingsRecurring)
      .values({ userId: me, kind: "transfer", accountId: bank.id, counterAccountId: broker.id, holdingId: etf.id, amount: 5000, dayOfMonth: 5, mode: "confirm" })
      .returning();
    await buyHolding(me, buy(etf.id, bank.id), NOW);

    expect(await deleteHolding(me, etf.id)).toBe("006208 富邦台50");

    expect(await getDb().select().from(savingsRecurring).where(eq(savingsRecurring.id, rule.id))).toEqual([]);
    expect((await transactions()).map((t) => [t.amount, t.holdingId, t.shares])).toEqual([[4916, null, 19]]);
  });

  it("投資帳戶停用了_不能修改持股（跟新增、買進、賣出一樣），資料不變", async () => {
    const { broker, etf } = await setup();
    await getDb().update(savingsAccounts).set({ active: false }).where(eq(savingsAccounts.id, broker.id));

    expect(await userError(updateHolding(me, etf.id, { shares: "132", cost: "30,700" }))).toBe("這個帳戶已停用，請先恢復");
    expect(await holdingOf(etf.id)).toMatchObject({ shares: 12, cost: 3000 });
  });

  it("別人的持股：修改當作找不到、刪除回 null，都不變", async () => {
    const theirBroker = await insertAccount({ name: "別人的證券", kind: "investment", userId: other });
    const theirs = await insertHolding({ userId: other, accountId: theirBroker.id });

    expect(await userError(updateHolding(me, theirs.id, { shares: "1", cost: "1" }))).toBe(HOLDING_NOT_FOUND);
    expect(await deleteHolding(me, theirs.id)).toBeNull();
    expect(await holdingOf(theirs.id)).toMatchObject({ shares: 12, cost: 3000 });
  });
});

describe("splitHolding（股票分割：股數照比例換算、總成本不變，不產生紀錄）", () => {
  async function splitSetup(shares: number, cost: number) {
    const bank = await insertAccount({ name: "台銀" });
    const broker = await insertAccount({ name: "臺銀證券", kind: "investment" });
    const etf = await insertHolding({ accountId: broker.id, shares, cost });
    return { bank, broker, etf };
  }

  it("500 股、總成本 60,250 分割 1 股變成 4 股_2,000 股，總成本照舊 60,250；回傳換算前的股數；不產生紀錄", async () => {
    const { etf } = await splitSetup(500, 60_250);

    const result = await splitHolding(me, etf.id, { kind: "split", ratio: "4" });

    expect(result).toMatchObject({ before: 500, holding: { id: etf.id, shares: 2000, cost: 60_250 } });
    expect(await holdingOf(etf.id)).toMatchObject({ shares: 2000, cost: 60_250 });
    expect(await transactions()).toEqual([]);
  });

  it("反分割：2,000 股每 4 股併成 1 股_500 股；1,003 股每 10 股併成 1 股_零股捨去剩 100 股；總成本都不變", async () => {
    const { etf } = await splitSetup(2000, 60_250);
    await splitHolding(me, etf.id, { kind: "reverse", ratio: "4" });
    expect(await holdingOf(etf.id)).toMatchObject({ shares: 500, cost: 60_250 });

    await getDb().update(savingsHoldings).set({ shares: 1003, cost: 100_000 }).where(eq(savingsHoldings.id, etf.id));
    await splitHolding(me, etf.id, { kind: "reverse", ratio: "10" });
    expect(await holdingOf(etf.id)).toMatchObject({ shares: 100, cost: 100_000 });
  });

  it("這一檔的定期定額不用改：規則照舊", async () => {
    const { bank, broker, etf } = await splitSetup(500, 60_250);
    const [rule] = await getDb()
      .insert(savingsRecurring)
      .values({ userId: me, kind: "transfer", accountId: bank.id, counterAccountId: broker.id, holdingId: etf.id, amount: 5000, dayOfMonth: 5, mode: "confirm" })
      .returning();

    await splitHolding(me, etf.id, { kind: "split", ratio: "4" });

    expect((await getDb().select().from(savingsRecurring).where(eq(savingsRecurring.id, rule.id)))[0]).toEqual(rule);
  });

  it("換算後不到 1 股或超過 10 億股_擋下，股數不變", async () => {
    const { etf } = await splitSetup(3, 300);
    expect(await userError(splitHolding(me, etf.id, { kind: "reverse", ratio: "4" }))).toContain("不到 1 股");

    await getDb().update(savingsHoldings).set({ shares: 600_000_000 }).where(eq(savingsHoldings.id, etf.id));
    expect(await userError(splitHolding(me, etf.id, { kind: "split", ratio: "2" }))).toContain("10 億股");
    expect(await holdingOf(etf.id)).toMatchObject({ shares: 600_000_000, cost: 300 });
  });

  it("比例不對（1、小數）_擋下，股數不變", async () => {
    const { etf } = await splitSetup(500, 60_250);

    for (const ratio of ["1", "2.5"]) expect(await userError(splitHolding(me, etf.id, { kind: "split", ratio }))).toContain("比例");
    expect(await holdingOf(etf.id)).toMatchObject({ shares: 500, cost: 60_250 });
  });

  it("投資帳戶停用了_不能分割（跟修改持股一樣），資料不變", async () => {
    const { broker, etf } = await splitSetup(500, 60_250);
    await getDb().update(savingsAccounts).set({ active: false }).where(eq(savingsAccounts.id, broker.id));

    expect(await userError(splitHolding(me, etf.id, { kind: "split", ratio: "4" }))).toBe("這個帳戶已停用，請先恢復");
    expect(await holdingOf(etf.id)).toMatchObject({ shares: 500 });
  });

  it("別人的持股（IDOR）_當作找不到，他的股數與成本不變；id 不是資料 id 也是找不到", async () => {
    const theirBroker = await insertAccount({ name: "別人的證券", kind: "investment", userId: other });
    const theirs = await insertHolding({ userId: other, accountId: theirBroker.id, shares: 500, cost: 60_250 });

    expect(await userError(splitHolding(me, theirs.id, { kind: "split", ratio: "4" }))).toBe(HOLDING_NOT_FOUND);
    expect(await userError(splitHolding(me, 0, { kind: "split", ratio: "4" }))).toBe(HOLDING_NOT_FOUND);
    expect(await holdingOf(theirs.id)).toMatchObject({ shares: 500, cost: 60_250 });
  });

  it("先鎖使用者、再鎖帳戶（for share）、最後鎖持股（for update），然後才改股數", async () => {
    const { etf } = await splitSetup(500, 60_250);
    const statements = logQueries(getDb());

    await splitHolding(me, etf.id, { kind: "split", ratio: "4" });

    const at = (pattern: RegExp) => statements.findIndex((sql) => pattern.test(sql));
    const order = [
      at(/^begin$/),
      at(/from "core_users" where .* for key share$/i),
      at(/from "savings_accounts" where .* for share$/i),
      at(/from "savings_holdings" where .* for update$/i),
      at(/^update "savings_holdings"/i),
    ];
    expect(order.every((index) => index >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });
});

describe("buyHolding（買進）", () => {
  it("寫一筆存款轉到投資帳戶的轉帳（股數、成本變動），持股加上股數與實際扣款；備註沒填是「買進 006208 19 股」", async () => {
    const { bank, broker, etf } = await setup();

    const { transaction, holding } = await buyHolding(me, buy(etf.id, bank.id), NOW);

    expect(transaction).toMatchObject({ userId: me, kind: "transfer", accountId: bank.id, counterAccountId: broker.id, amount: 4916, date: "2026-10-05", holdingId: etf.id, shares: 19, costChange: 4916, note: "買進 006208 19 股" });
    expect(holding).toMatchObject({ shares: 31, cost: 7916 });
  });

  it("錢要從存款帳戶出；帳戶停用或日期在未來都不行；都不寫入", async () => {
    const { etf } = await setup();
    const card = await insertAccount({ name: "國泰卡", kind: "credit" });
    const closed = await insertAccount({ name: "舊帳戶", active: false });
    const late = await insertAccount({ name: "新帳戶", createdAt: new Date("2026-10-10T04:00:00Z") });

    expect(await userError(buyHolding(me, buy(etf.id, card.id), NOW))).toBe("買進賣出的錢要從存款帳戶轉，請選存款帳戶");
    expect(await userError(buyHolding(me, buy(etf.id, closed.id), NOW))).toBe("這個帳戶已停用，請先恢復");
    expect(await userError(buyHolding(me, buy(etf.id, late.id, { date: "2026-10-16" }), NOW))).toBe("不能記錄未來的日期");
    expect(await transactions()).toEqual([]);
    expect(await holdingOf(etf.id)).toMatchObject({ shares: 12, cost: 3000 });
  });

  it("買進的日期（10/05）早於扣款帳戶開始記帳（10/10，起始 20,000）_照樣寫入、持股照樣加上；扣款帳戶的餘額已經包含這筆，照舊 20,000", async () => {
    const { etf } = await setup();
    const late = await insertAccount({ name: "新帳戶", openingBalance: 20_000, createdAt: new Date("2026-10-10T04:00:00Z") });

    await buyHolding(me, buy(etf.id, late.id), NOW);

    expect(accountBalances(await listAccounts(me), await accountMonthFlows(me, "2026-10-15")).get(late.id)?.balance).toBe(20_000);
    expect(await holdingOf(etf.id)).toMatchObject({ shares: 31, cost: 7916 });
  });

  it("總成本會超過 1 億_擋下", async () => {
    const { bank, broker } = await setup();
    const big = await insertHolding({ accountId: broker.id, symbol: "2330", name: "台積電", shares: 40_000, cost: 99_999_000 });

    expect(await userError(buyHolding(me, buy(big.id, bank.id, { amount: "1,001" }), NOW))).toBe("持股的總成本不能超過 1 億元");
  });

  it("別人的持股、或用別人的帳戶扣款_當作找不到，什麼都不寫", async () => {
    const { bank, etf } = await setup();
    const theirBank = await insertAccount({ name: "別人的台銀", userId: other });
    const theirBroker = await insertAccount({ name: "別人的證券", kind: "investment", userId: other });
    const theirs = await insertHolding({ userId: other, accountId: theirBroker.id });

    expect(await userError(buyHolding(me, buy(theirs.id, bank.id), NOW))).toBe(HOLDING_NOT_FOUND);
    expect(await userError(buyHolding(me, buy(etf.id, theirBank.id), NOW))).toBe(ACCOUNT_NOT_FOUND);
    expect(await transactions()).toEqual([]);
    expect(await holdingOf(theirs.id)).toMatchObject({ shares: 12, cost: 3000 });
  });

  it("先鎖使用者、再鎖帳戶（for share）、最後鎖持股（for update），然後才寫紀錄與改持股", async () => {
    const { bank, etf } = await setup();
    const statements = logQueries(getDb());

    await buyHolding(me, buy(etf.id, bank.id), NOW);

    const at = (pattern: RegExp) => statements.findIndex((sql) => pattern.test(sql));
    const order = [
      at(/^begin$/),
      at(/from "core_users" where .* for key share$/i),
      at(/from "savings_accounts" where .* for share$/i),
      at(/from "savings_holdings" where .* for update$/i),
      at(/^insert into "savings_transactions"/i),
      at(/^update "savings_holdings"/i),
    ];
    expect(order.every((index) => index >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });
});

describe("sellHolding（賣出：移除的成本照平均成本）", () => {
  it("12 股成本 3,000 賣 5 股入帳 1,300_移除成本 1,250，剩 7 股 1,750；紀錄是投資轉到存款，股數 -5、成本變動 -1,250", async () => {
    const { bank, broker, etf } = await setup();

    const { transaction, holding } = await sellHolding(me, sell(etf.id, bank.id), NOW);

    expect(transaction).toMatchObject({ kind: "transfer", accountId: broker.id, counterAccountId: bank.id, amount: 1300, shares: -5, costChange: -1250, note: "賣出 006208 5 股" });
    expect(holding).toMatchObject({ shares: 7, cost: 1750 });
  });

  it("全部賣完_成本歸零", async () => {
    const { bank, etf } = await setup();

    expect((await sellHolding(me, sell(etf.id, bank.id, { shares: "12", amount: "3,104" }), NOW)).holding).toMatchObject({ shares: 0, cost: 0 });
  });

  it("賣得比持有的多_擋下，什麼都不寫", async () => {
    const { bank, etf } = await setup();

    expect(await userError(sellHolding(me, sell(etf.id, bank.id, { shares: "13" }), NOW))).toBe("目前只有 12 股，不能賣更多");
    expect(await transactions()).toEqual([]);
  });

  it("賣別人的持股_當作找不到", async () => {
    const { bank } = await setup();
    const theirBroker = await insertAccount({ name: "別人的證券", kind: "investment", userId: other });
    const theirs = await insertHolding({ userId: other, accountId: theirBroker.id });

    expect(await userError(sellHolding(me, sell(theirs.id, bank.id), NOW))).toBe(HOLDING_NOT_FOUND);
    expect(await holdingOf(theirs.id)).toMatchObject({ shares: 12 });
  });

  it("賣出的錢入帳到別人的帳戶_當作找不到，什麼都不寫、持股不變", async () => {
    const { etf } = await setup();
    const theirBank = await insertAccount({ name: "別人的台銀", userId: other });

    expect(await userError(sellHolding(me, sell(etf.id, theirBank.id), NOW))).toBe(ACCOUNT_NOT_FOUND);
    expect(await transactions()).toEqual([]);
    expect(await holdingOf(etf.id)).toMatchObject({ shares: 12, cost: 3000 });
  });
});

describe("交割日（台股 T+2：持股成交當天就加減，存款到交割日才扣或入帳）", () => {
  const balanceOn = async (accountId: number, today: string) => accountBalances(await listAccounts(me), await accountMonthFlows(me, today)).get(accountId)?.balance;

  async function funded() {
    const bank = await insertAccount({ name: "台銀", openingBalance: 50_000 });
    const broker = await insertAccount({ name: "臺銀證券", kind: "investment" });
    const etf = await insertHolding({ accountId: broker.id });
    return { bank, broker, etf };
  }

  it("10/14（週三）買進 4,916_交割日 10/16；持股當天就加上，存款 10/14、10/15 還是 50,000，10/16 起扣成 45,084", async () => {
    const { bank, etf } = await funded();

    const { transaction, holding } = await buyHolding(me, buy(etf.id, bank.id, { date: "2026-10-14" }), NOW);

    expect(transaction).toMatchObject({ date: "2026-10-14", settleDate: "2026-10-16" });
    expect(holding).toMatchObject({ shares: 31, cost: 7916 });
    expect(await balanceOn(bank.id, "2026-10-14")).toBe(50_000);
    expect(await balanceOn(bank.id, "2026-10-15")).toBe(50_000);
    expect(await balanceOn(bank.id, "2026-10-16")).toBe(45_084);
  });

  it("賣出一樣：10/14 賣出入帳 1,300_10/16 才入帳；交割日照券商改成 10/19_那天才入帳", async () => {
    const { bank, etf } = await funded();

    const { transaction } = await sellHolding(me, sell(etf.id, bank.id, { settleDate: "2026-10-19" }), NOW);

    expect(transaction).toMatchObject({ date: "2026-10-14", settleDate: "2026-10-19" });
    expect(await holdingOf(etf.id)).toMatchObject({ shares: 7 });
    expect(await balanceOn(bank.id, "2026-10-16")).toBe(50_000);
    expect(await balanceOn(bank.id, "2026-10-19")).toBe(51_300);
  });

  it("10/08 成交、10/13 交割（10/09 國慶補假）、扣款帳戶 10/10 開始記帳（起始 20,000）_開始記帳那天銀行還沒扣，交割後照樣扣", async () => {
    const { etf } = await funded();
    const late = await insertAccount({ name: "新帳戶", openingBalance: 20_000, startDate: "2026-10-10" });

    const { transaction } = await buyHolding(me, buy(etf.id, late.id, { date: "2026-10-08" }), NOW);

    expect(transaction.settleDate).toBe("2026-10-13");
    expect(await balanceOn(late.id, "2026-10-12")).toBe(20_000);
    expect(await balanceOn(late.id, "2026-10-13")).toBe(15_084);
  });

  it("還沒交割的列在 pendingSettlements：買進是扣款（負的）、賣出是入帳（正的），同一天同一個帳戶加起來；交割日到了就不列；別人的不列", async () => {
    const { bank, etf } = await funded();
    const theirBank = await insertAccount({ name: "別人的台銀", userId: other });
    const theirBroker = await insertAccount({ name: "別人的證券", kind: "investment", userId: other });
    const theirs = await insertHolding({ userId: other, accountId: theirBroker.id });

    await buyHolding(me, buy(etf.id, bank.id, { date: "2026-10-14" }), NOW);
    await sellHolding(me, sell(etf.id, bank.id), NOW);
    await buyHolding(me, buy(etf.id, bank.id, { date: "2026-10-15", amount: "1,000" }), NOW);
    await buyHolding(other, buy(theirs.id, theirBank.id, { date: "2026-10-14" }), NOW);

    expect(await pendingSettlements(me, "2026-10-15")).toEqual([
      { accountId: bank.id, date: "2026-10-16", amount: -3616 },
      { accountId: bank.id, date: "2026-10-19", amount: -1000 },
    ]);
    expect(await pendingSettlements(me, "2026-10-16")).toEqual([{ accountId: bank.id, date: "2026-10-19", amount: -1000 }]);
  });

  it("資產走勢每天的流量照交割日算：10/14 買進的那筆算在 10/16，今天（10/15）以前還沒交割的不算", async () => {
    const { bank, etf } = await funded();

    await buyHolding(me, buy(etf.id, bank.id, { date: "2026-10-14" }), NOW);

    expect(await accountDayFlows(me, "2026-10-01", "2026-10-15")).toEqual([]);
    expect(await accountDayFlows(me, "2026-10-01", "2026-10-16")).toEqual([
      expect.objectContaining({ accountId: bank.id, date: "2026-10-16", transferOut: 4916 }),
      expect.objectContaining({ date: "2026-10-16", transferIn: 4916 }),
    ]);
  });

  it("還沒扣款時更新餘額照銀行的數字填（50,000）_差額是 0，不會多記一筆調整", async () => {
    const { bank, etf } = await funded();
    await buyHolding(me, buy(etf.id, bank.id, { date: "2026-10-14" }), NOW);

    expect((await updateBalance(me, { accountId: String(bank.id), actual: "50,000" }, NOW)).delta).toBe(0);
  });

  it("修改買賣紀錄的日期_交割日跟著重算（10/07 改成 10/08_10/13）；有填交割日照填的（買進可以早於成交日，券商先扣款）；只改備註_交割日不變", async () => {
    const { bank, broker, etf } = await funded();
    const { transaction } = await buyHolding(me, buy(etf.id, bank.id), NOW);
    const same = { kind: "transfer", accountId: String(bank.id), counterAccountId: String(broker.id), categoryId: "", amount: "4,916" };
    expect(transaction.settleDate).toBe("2026-10-07");

    expect(await updateTransaction(me, transaction.id, { ...same, date: "2026-10-08", settleDate: "", note: "" }, NOW)).toMatchObject({ date: "2026-10-08", settleDate: "2026-10-13" });
    expect(await updateTransaction(me, transaction.id, { ...same, date: "2026-10-08", settleDate: "2026-10-14", note: "" }, NOW)).toMatchObject({ settleDate: "2026-10-14" });
    expect(await updateTransaction(me, transaction.id, { ...same, date: "2026-10-08", settleDate: "", note: "颱風停市" }, NOW)).toMatchObject({ settleDate: "2026-10-14", note: "颱風停市" });
    expect(await updateTransaction(me, transaction.id, { ...same, date: "2026-10-08", settleDate: "2026-10-07", note: "" }, NOW)).toMatchObject({ settleDate: "2026-10-07" });
    expect(await userError(updateTransaction(me, transaction.id, { ...same, date: "2026-10-08", settleDate: "2026-09-23", note: "" }, NOW))).toBe("扣款日最早是成交前 14 天");
  });
});

describe("tradeDays（資產走勢上標出買賣的那天）", () => {
  it("since 以後自己的買賣照成交日列出代號與股數（賣出是負的）；一般轉帳、更早的與別人的不列", async () => {
    const { bank, broker, etf } = await setup();
    const theirBank = await insertAccount({ name: "別人的台銀", userId: other });
    const theirBroker = await insertAccount({ name: "別人的證券", kind: "investment", userId: other });
    const theirs = await insertHolding({ userId: other, accountId: theirBroker.id });

    await buyHolding(me, buy(etf.id, bank.id, { date: "2026-09-30" }), NOW);
    await buyHolding(me, buy(etf.id, bank.id, { date: "2026-10-05" }), NOW);
    await sellHolding(me, sell(etf.id, bank.id), NOW);
    await buyHolding(other, buy(theirs.id, theirBank.id, { date: "2026-10-06" }), NOW);
    await getDb().insert(savingsTransactions).values({ userId: me, kind: "transfer", accountId: bank.id, counterAccountId: broker.id, amount: 100, date: "2026-10-07" });

    expect(await tradeDays(me, "2026-10-01")).toEqual([
      { date: "2026-10-05", symbol: "006208", shares: 19 },
      { date: "2026-10-14", symbol: "006208", shares: -5 },
    ]);
  });
});

describe("tradeRecords（投資頁每月回顧的買賣）", () => {
  it("since 以後自己的買賣照成交日新的在前：買進的成本變化是扣款，賣出是負的移除成本（照均價）；一般轉帳與更早的不列", async () => {
    const { bank, broker, etf } = await setup();

    await buyHolding(me, buy(etf.id, bank.id, { date: "2026-09-30" }), NOW);
    await buyHolding(me, buy(etf.id, bank.id, { date: "2026-10-05" }), NOW);
    await sellHolding(me, sell(etf.id, bank.id), NOW);
    await getDb().insert(savingsTransactions).values({ userId: me, kind: "transfer", accountId: bank.id, counterAccountId: broker.id, amount: 100, date: "2026-10-07" });

    // 9/30 與 10/5 各買 19 股 4,916 後是 50 股 12,832 賣 5 股移除 12,832 乘 5 除以 50 是 1,283
    expect((await tradeRecords(me, "2026-10-01")).map(({ date, symbol, name, shares, amount, costChange }) => ({ date, symbol, name, shares, amount, costChange }))).toEqual([
      { date: "2026-10-14", symbol: "006208", name: "富邦台50", shares: -5, amount: 1300, costChange: -1283 },
      { date: "2026-10-05", symbol: "006208", name: "富邦台50", shares: 19, amount: 4916, costChange: 4916 },
    ]);
  });

  it("持股刪掉後買賣紀錄留著_照樣列出（代號與名稱是 null），已實現損益才不會不見", async () => {
    const { bank, etf } = await setup();
    await buyHolding(me, buy(etf.id, bank.id), NOW);
    await sellHolding(me, sell(etf.id, bank.id), NOW);

    await deleteHolding(me, etf.id);

    expect((await tradeRecords(me, "2026-10-01")).map((row) => [row.symbol, row.name, row.shares])).toEqual([
      [null, null, -5],
      [null, null, 19],
    ]);
  });

  it("別人的買賣不會出現（IDOR）", async () => {
    const { bank, etf } = await setup();
    const theirBank = await insertAccount({ name: "別人的台銀", userId: other });
    const theirBroker = await insertAccount({ name: "別人的證券", kind: "investment", userId: other });
    const theirs = await insertHolding({ userId: other, accountId: theirBroker.id, symbol: "2330", name: "台積電" });
    await buyHolding(me, buy(etf.id, bank.id), NOW);
    await buyHolding(other, buy(theirs.id, theirBank.id, { date: "2026-10-06" }), NOW);

    expect((await tradeRecords(me, "2026-10-01")).map((row) => row.symbol)).toEqual(["006208"]);
    expect((await tradeRecords(other, "2026-10-01")).map((row) => row.symbol)).toEqual(["2330"]);
  });
});

describe("刪除與修改買賣紀錄", () => {
  it("刪除買進_持股扣回股數與成本；刪除賣出_持股加回賣掉的股數與移除的成本", async () => {
    const { bank, etf } = await setup();
    const bought = await buyHolding(me, buy(etf.id, bank.id), NOW);
    const sold = await sellHolding(me, sell(etf.id, bank.id), NOW);
    // 買進後 31 股 7,916 賣 5 股照平均成本移除 7,916 乘 5 除以 31 四捨五入是 1,277 剩 26 股 6,639
    expect(sold.holding).toMatchObject({ shares: 26, cost: 6639 });

    expect(await deleteTransaction(me, sold.transaction.id)).toBe(true);
    expect(await holdingOf(etf.id)).toMatchObject({ shares: 31, cost: 7916 });
    expect(await deleteTransaction(me, bought.transaction.id)).toBe(true);
    expect(await holdingOf(etf.id)).toMatchObject({ shares: 12, cost: 3000 });
  });

  it("同時按兩次刪除_只扣回一次", async () => {
    const { bank, etf } = await setup();
    const { transaction } = await buyHolding(me, buy(etf.id, bank.id), NOW);

    const results = await Promise.all([deleteTransaction(me, transaction.id), deleteTransaction(me, transaction.id)]);

    expect(results.filter(Boolean)).toHaveLength(1);
    expect(await holdingOf(etf.id)).toMatchObject({ shares: 12, cost: 3000 });
  });

  it("之後改過持股讓扣回後變成負的_夾在 0；持股已經刪掉_只刪紀錄", async () => {
    const { bank, broker, etf } = await setup();
    const { transaction } = await buyHolding(me, buy(etf.id, bank.id), NOW);
    await updateHolding(me, etf.id, { shares: "10", cost: "2,000" });

    await deleteTransaction(me, transaction.id);
    expect(await holdingOf(etf.id)).toMatchObject({ shares: 0, cost: 0 });

    const tw50 = await insertHolding({ accountId: broker.id, symbol: "0050", name: "元大台灣50" });
    const second = await buyHolding(me, buy(tw50.id, bank.id), NOW);
    await deleteHolding(me, tw50.id);
    expect(await deleteTransaction(me, second.transaction.id)).toBe(true);
    expect(await transactions()).toEqual([]);
  });

  it("刪除別人的買賣紀錄_回 false，他的持股不變", async () => {
    const theirBank = await insertAccount({ name: "別人的台銀", userId: other });
    const theirBroker = await insertAccount({ name: "別人的證券", kind: "investment", userId: other });
    const theirs = await insertHolding({ userId: other, accountId: theirBroker.id });
    const { transaction } = await buyHolding(other, buy(theirs.id, theirBank.id), NOW);

    expect(await deleteTransaction(me, transaction.id)).toBe(false);
    expect(await holdingOf(theirs.id)).toMatchObject({ shares: 31 });
  });

  it("修改買賣紀錄只能改日期與備註（表單送回原本的帳戶與金額沒關係）；改金額、帳戶或類型_擋下", async () => {
    const { bank, broker, etf } = await setup();
    const { transaction } = await buyHolding(me, buy(etf.id, bank.id), NOW);
    const same = { kind: "transfer", accountId: String(bank.id), counterAccountId: String(broker.id), categoryId: "", amount: "4,916" };

    expect(await updateTransaction(me, transaction.id, { ...same, date: "2026-10-06", note: "10 月定期定額" }, NOW)).toMatchObject({ date: "2026-10-06", note: "10 月定期定額", amount: 4916, shares: 19 });
    expect(await updateTransaction(me, transaction.id, { kind: "", accountId: "", counterAccountId: "", categoryId: "", amount: "", date: "2026-10-07", note: "" }, NOW)).toMatchObject({ date: "2026-10-07", note: null });

    const blocked = "買賣紀錄只能改日期和備註，要改金額或股數請刪除後重記";
    expect(await userError(updateTransaction(me, transaction.id, { ...same, amount: "5000", date: "2026-10-06", note: "" }, NOW))).toBe(blocked);
    expect(await userError(updateTransaction(me, transaction.id, { ...same, accountId: String(broker.id), date: "2026-10-06", note: "" }, NOW))).toBe(blocked);
    expect(await userError(updateTransaction(me, transaction.id, { ...same, kind: "expense", date: "2026-10-06", note: "" }, NOW))).toBe(blocked);
    expect(await holdingOf(etf.id)).toMatchObject({ shares: 31, cost: 7916 });
  });
});
