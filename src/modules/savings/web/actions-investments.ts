"use server";

import { requireModule } from "@/core/auth";
import { updateTags } from "@/core/cache";
import { INVALID_FORM_MESSAGE, formFields, formId } from "@/core/form";
import type { FormState } from "@/core/ui/form-message";
import { formatNumber, formatTwd } from "../lib/money";
import { savingsTags } from "../service/cache-tags";
import { addHolding, buyHolding, deleteHolding, sellHolding, splitHolding, updateHolding } from "../service/holdings";
import { attempt, remove } from "./action-helpers";

// 持股與買進賣出

const HOLDING_FIELDS = ["accountId", "symbol", "shares", "cost"] as const;
const HOLDING_UPDATE_FIELDS = ["shares", "cost"] as const;
const SPLIT_FIELDS = ["kind", "ratio"] as const;
const BUY_FIELDS = ["holdingId", "fromAccountId", "shares", "amount", "date", "settleDate", "note"] as const;
const SELL_FIELDS = ["holdingId", "toAccountId", "shares", "amount", "date", "settleDate", "note"] as const;

export async function createHoldingAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { id: userId } = await requireModule("savings");
  return attempt("新增持股", async () => {
    const holding = await addHolding(userId, formFields(formData, HOLDING_FIELDS));
    updateTags(savingsTags.holdings);
    return `已新增持股「${holding.symbol} ${holding.name}」`;
  });
}

export async function updateHoldingAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { id: userId } = await requireModule("savings");
  const id = formId(formData, "id");
  if (id === null) return { error: INVALID_FORM_MESSAGE };
  return attempt("儲存持股", async () => {
    const holding = await updateHolding(userId, id, formFields(formData, HOLDING_UPDATE_FIELDS));
    updateTags(savingsTags.holdings);
    return `已儲存「${holding.symbol} ${holding.name}」：${formatNumber(holding.shares)} 股，總成本 ${formatTwd(holding.cost)}`;
  });
}

export async function splitHoldingAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { id: userId } = await requireModule("savings");
  const id = formId(formData, "id");
  if (id === null) return { error: INVALID_FORM_MESSAGE };
  return attempt("股票分割", async () => {
    const { holding, before } = await splitHolding(userId, id, formFields(formData, SPLIT_FIELDS));
    // 只改股數 定期定額與買賣紀錄不動
    updateTags(savingsTags.holdings);
    return `已換算「${holding.symbol} ${holding.name}」：${formatNumber(before)} 股變成 ${formatNumber(holding.shares)} 股，總成本不變`;
  });
}

export async function deleteHoldingAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { id: userId } = await requireModule("savings");
  // 定期定額跟著刪 買賣紀錄留著但沒有代號了
  return remove(formData, "刪除持股", (id) => deleteHolding(userId, id), [savingsTags.holdings, savingsTags.recurring, savingsTags.transactions]);
}

export async function buyHoldingAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { id: userId } = await requireModule("savings");
  return attempt("記下買進", async () => {
    const { holding, transaction } = await buyHolding(userId, formFields(formData, BUY_FIELDS));
    updateTags(savingsTags.holdings, savingsTags.transactions);
    return `已記下買進 ${holding.symbol} ${formatNumber(transaction.shares ?? 0)} 股 ${formatTwd(transaction.amount)}`;
  });
}

export async function sellHoldingAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { id: userId } = await requireModule("savings");
  return attempt("記下賣出", async () => {
    const { holding, transaction } = await sellHolding(userId, formFields(formData, SELL_FIELDS));
    updateTags(savingsTags.holdings, savingsTags.transactions);
    return `已記下賣出 ${holding.symbol} ${formatNumber(Math.abs(transaction.shares ?? 0))} 股 ${formatTwd(transaction.amount)}`;
  });
}
