"use server";

import { requireModule } from "@/core/auth";
import { runAction } from "@/core/action";
import { updateTags } from "@/core/cache";
import { formText } from "@/core/form";
import type { FormState } from "@/core/ui/form-message";
import { koreanTags } from "../service/cache-tags";
import { setDailyNew } from "../service/settings";

export async function setDailyNewAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { id: userId } = await requireModule("korean");
  return runAction({ module: "korean", action: "設定每日新單字" }, async () => {
    const dailyNew = await setDailyNew(userId, formText(formData, "dailyNew"));
    updateTags(koreanTags.settings);
    return `每天學 ${dailyNew} 個新單字`;
  });
}
