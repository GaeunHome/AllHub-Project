"use server";

import { requireModule } from "@/core/auth";
import { runAction } from "@/core/action";
import { updateTags } from "@/core/cache";
import { formFlag, formText, INVALID_FORM_MESSAGE } from "@/core/form";
import type { FormState } from "@/core/ui/form-message";
import { CARD_ID_MAX_LENGTH } from "../lib/rules";
import { koreanTags } from "../service/cache-tags";
import { KoreanUserError } from "../service/errors";
import { setDailyNew } from "../service/settings";
import { setWordKnown, type KnownChange } from "../service/words";

export async function setDailyNewAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { id: userId } = await requireModule("korean");
  return runAction({ module: "korean", action: "設定每日新單字" }, async () => {
    const dailyNew = await setDailyNew(userId, formText(formData, "dailyNew"));
    updateTags(koreanTags.settings);
    return `每天學 ${dailyNew} 個新單字`;
  });
}

const KNOWN_MESSAGES: Record<KnownChange, string> = {
  marked: "標成已經會了，不再排進複習",
  restored: "取消已經會了，照原本的進度複習",
  reset: "取消已經會了，回到還沒學",
};

/** 單字庫頁的已經會了 known 是 true 標上 false 取消 */
export async function setWordKnownAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { id: userId } = await requireModule("korean");
  const card = formText(formData, "card");
  const known = formFlag(formData, "known");
  // 表單送來的字串 記進操作紀錄前先限長度
  return runAction({ module: "korean", action: known === false ? "取消已經會了" : "標成已經會了", target: card.slice(0, CARD_ID_MAX_LENGTH) }, async () => {
    if (known === null) throw new KoreanUserError(INVALID_FORM_MESSAGE);
    const change = await setWordKnown(userId, card, known);
    updateTags(koreanTags.cards);
    return KNOWN_MESSAGES[change];
  });
}
