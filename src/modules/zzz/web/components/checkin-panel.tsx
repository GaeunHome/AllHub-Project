import { requireModule } from "@/core/auth";
import { externalAssetUrl } from "@/core/external-url";
import { ExternalImage } from "@/core/ui/external-image";
import { Icon } from "@/core/ui/icon";
import { InfoTip } from "@/core/ui/info-tip";
import { LoadingState, Skeleton } from "@/core/ui/skeleton";
import { checkinAction } from "../actions";
import { rewardCells } from "../../lib/checkin";
import type { ZzzAccountView } from "../../service/accounts";
import { cachedCheckin, cachedRewards } from "../../service/cached";
import { refreshLoginAfter } from "../cookie-flag";
import { AccountActionForm } from "./account-action-form";
import { ZzzTitle } from "./zzz-visuals";

/**
 * 本月已簽幾天與每天的獎勵 領過的變淡打勾 今天的框起來
 * 簽到狀態的 cookie 失效標記交給便箋 這裡讀到登入過期只排換新
 */
export async function CheckinPanel({ account }: { account: ZzzAccountView }) {
  const user = await requireModule("zzz");
  const [status, rewards] = await Promise.all([cachedCheckin(user.id, account.id), cachedRewards(user.id, account.id)]);
  refreshLoginAfter(user.id, account.id, status, rewards);
  const info = status.ok ? status.info : null;
  const cells = rewards.ok ? rewardCells(rewards.rewards.awards, info) : [];

  return (
    <section aria-labelledby="zzz-checkin-title" className="zzz-panel">
      <ZzzTitle
        id="zzz-checkin-title"
        info={<InfoTip label="關於每日簽到">每天台北凌晨 1 點自動簽到，簽好會通知你</InfoTip>}
        actions={
          info?.isSigned ? (
            <span className="chip chip-success">
              <Icon name="check" className="size-3.5" />
              今天已簽到
            </span>
          ) : (
            <div className="flex">
              <AccountActionForm action={checkinAction} accountId={account.id} label="簽到" pendingLabel="簽到中…" icon="calendar-check" />
            </div>
          )
        }
      >
        每日簽到
      </ZzzTitle>
      {status.ok ? (
        <p className="text-ink">
          本月已簽 <span className="text-2xl font-black text-zzz-yellow tabular-nums">{info?.totalSignDay ?? "—"}</span> 天
        </p>
      ) : (
        <p className="notice">
          <Icon name="circle-alert" />
          簽到狀態：{status.message}
        </p>
      )}
      {rewards.ok ? (
        cells.length > 0 && (
          <ol className="zzz-rewards" aria-label="這個月的簽到獎勵">
            {cells.map((cell) => (
              <li key={cell.day} className="zzz-reward" data-claimed={cell.claimed || undefined} data-today={cell.today || undefined} aria-current={cell.today ? "date" : undefined}>
                <span className="zzz-reward-art">
                  <ExternalImage src={externalAssetUrl(cell.icon)} alt={cell.name ?? `第 ${cell.day} 天`} width={40} height={40} className="size-10 object-contain" />
                  {cell.claimed && (
                    <span className="zzz-reward-check" aria-label="已領取" role="img">
                      <Icon name="check" className="size-3" />
                    </span>
                  )}
                </span>
                <span className="zzz-reward-count">×{cell.count ?? "?"}</span>
              </li>
            ))}
          </ol>
        )
      ) : (
        <p className="notice">
          <Icon name="circle-alert" />
          簽到獎勵：{rewards.message}
        </p>
      )}
    </section>
  );
}

export function CheckinPanelSkeleton() {
  return (
    <LoadingState label="載入每日簽到…" className="zzz-panel">
      <Skeleton className="h-7 w-32" />
      <Skeleton className="h-8 w-40" />
      <Skeleton className="h-36 w-full" />
    </LoadingState>
  );
}
