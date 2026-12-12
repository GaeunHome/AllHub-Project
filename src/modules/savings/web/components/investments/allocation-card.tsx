import { Icon } from "@/core/ui/icon";
import { InfoTip } from "@/core/ui/info-tip";
import { CardHeader } from "@/core/ui/page-header";
import type { AllocationGroup, HoldingAllocation } from "../../../lib/allocation";
import { formatTwd } from "../../../lib/money";
import { shareText } from "../../format";
import { Meter } from "../dashboard/meter";
import { Ticker } from "../visuals";

const GROUP_LABEL: Record<AllocationGroup["kind"], string> = { etf: "ETF", stock: "個股" };
// 跟資產走勢的投資與存款同兩個顏色
const GROUP_KEY: Record<AllocationGroup["kind"], string> = { etf: "fin-key-investment", stock: "fin-key-deposit" };

/**
 * 啟用中的證券帳戶的持股合起來 一檔一條照市值排 上面一條分 ETF 與個股
 * 站長的決定 只提醒個股 單一個股超過四成那一條與提醒是橙色 不給買賣建議
 */
export function AllocationCard({ allocation }: { allocation: HoldingAllocation }) {
  return (
    <section aria-labelledby="fin-allocation" className="card min-w-0 overflow-hidden p-0">
      <div className="px-4 pt-3.5 pb-3">
        <CardHeader id="fin-allocation">
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
            持股配置
            <InfoTip label="持股配置怎麼算">啟用中的證券帳戶合起來照收盤價算，代號 00 開頭的算 ETF</InfoTip>
          </span>
        </CardHeader>
      </div>
      {allocation.priced ? (
        <div className="stack px-4 pb-4">
          {allocation.rows
            .filter((row) => row.concentrated)
            .map((row) => (
              <p key={row.symbol} className="fin-alert">
                <Icon name="circle-alert" className="size-4 shrink-0" />
                <span>{`${row.name} 佔持股市值 ${shareText(row.percent)}，超過四成`}</span>
              </p>
            ))}
          <div className="flex flex-col gap-2">
            <div className="fin-split" aria-hidden="true">
              {allocation.groups.map((group) => (
                <span key={group.kind} className={GROUP_KEY[group.kind]} style={{ width: `${group.percent}%` }} />
              ))}
            </div>
            <dl className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
              {allocation.groups.map((group) => (
                <div key={group.kind} className="flex items-center gap-1.5">
                  <span className={`fin-key ${GROUP_KEY[group.kind]}`} aria-hidden="true" />
                  <dt className="font-semibold text-ink">{GROUP_LABEL[group.kind]}</dt>
                  <dd className="text-ink fin-num tabular-nums">{formatTwd(group.value)}</dd>
                  <dd className="font-semibold text-ink fin-num tabular-nums">{shareText(group.percent)}</dd>
                </div>
              ))}
            </dl>
          </div>
          <ol aria-label="每一檔佔持股市值" className="flex flex-col gap-3">
            {allocation.rows.map((row) => (
              <li key={row.symbol} className="grid grid-cols-[minmax(0,1fr)_auto_4.25rem] items-center gap-x-3 gap-y-1.5">
                <span className="flex min-w-0 items-center gap-2 text-sm font-semibold text-ink">
                  <Ticker symbol={row.symbol} />
                  <span className="min-w-0 truncate">{row.name}</span>
                </span>
                <span className="text-right text-sm text-ink-soft fin-num tabular-nums">{formatTwd(row.value)}</span>
                <span className={`text-right text-sm font-bold fin-num tabular-nums ${row.concentrated ? "fin-warn" : "text-ink"}`}>{shareText(row.percent)}</span>
                <Meter percent={row.percent} over={row.concentrated} className="col-span-3 h-1.5" />
              </li>
            ))}
          </ol>
        </div>
      ) : (
        <p className="px-4 pb-4 text-ink">股價暫時無法讀取</p>
      )}
    </section>
  );
}
