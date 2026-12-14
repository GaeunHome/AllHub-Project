import { Suspense } from "react";
import { requireModule } from "@/core/auth";
import { formatTaipeiMonthDay } from "@/core/time";
import { ActionButton } from "@/core/ui/action-button";
import { InfoTip } from "@/core/ui/info-tip";
import { setAutoRedeemAction } from "../actions";
import type { ZzzAccountView } from "../../service/accounts";
import { cachedRedeemHistory } from "../../service/cached";
import { RedeemForm } from "./redeem-form";
import { ZzzTitle } from "./zzz-visuals";

/** 自動兌換只記答案不會變的 見 lib/redeem.ts */
const RESULTS: Record<string, string> = { success: "兌換成功", already: "已兌換過", expired: "已過期", invalid: "無效" };

/** 輸入框加兌換 自動兌換的開關與它最近試過的碼 */
export function RedeemPanel({ account }: { account: ZzzAccountView }) {
  return (
    <section aria-labelledby="zzz-redeem-title" className="zzz-panel">
      <ZzzTitle id="zzz-redeem-title">兌換碼</ZzzTitle>
      <RedeemForm accountId={account.id} />
      <AutoRedeemSwitch account={account} />
      <Suspense fallback={null}>
        <RedeemHistory accountId={account.id} />
      </Suspense>
    </section>
  );
}

/**
 * 每天把社群整理的新兌換碼送到這個帳號 cookie 少了兌換要用的鍵時不能打開
 * 已經打開的照樣可以關掉
 */
export function AutoRedeemSwitch({ account }: { account: ZzzAccountView }) {
  const locked = !account.canAutoRedeem && !account.autoRedeem;
  return (
    <div className="flex items-start gap-1">
      <ActionButton
        action={setAutoRedeemAction}
        fields={{ accountId: account.id, enabled: String(!account.autoRedeem) }}
        role="switch"
        aria-checked={account.autoRedeem}
        disabled={locked}
        formClassName="flex flex-col items-start gap-1"
        className="btn-secondary"
      >
        <span aria-hidden className="switch-visual" />
        自動兌換新的兌換碼
      </ActionButton>
      <span className="flex h-11 items-center">
        <InfoTip label="關於自動兌換">{account.canAutoRedeem ? "每天下午自動兌換社群整理的新兌換碼，成功會通知你" : "cookie 少了 cookie_token_v2，請重新貼上"}</InfoTip>
      </span>
    </div>
  );
}

async function RedeemHistory({ accountId }: { accountId: number }) {
  const user = await requireModule("zzz");
  const rows = await cachedRedeemHistory(user.id, accountId);
  if (rows.length === 0) return null;
  return (
    <div className="stack">
      <h3 className="font-semibold text-ink">最近自動兌換</h3>
      <ul className="zzz-checklist">
        {rows.map((row) => (
          <li key={row.code} className="zzz-check">
            <span className="font-mono tracking-wider text-ink">{row.code}</span>
            <span className="flex items-center gap-3">
              <span className="zzz-check-state" data-state={row.result === "success" ? "done" : undefined}>
                {RESULTS[row.result] ?? row.result}
              </span>
              <span className="text-sm text-ink-soft tabular-nums">{formatTaipeiMonthDay(row.createdAt)}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
