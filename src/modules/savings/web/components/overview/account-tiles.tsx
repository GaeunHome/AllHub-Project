import { formatSlashDate } from "../../../lib/dates";
import { formatTwd } from "../../../lib/money";
import type { AccountTile } from "../../overview-view";
import type { PendingSettlement } from "../../../service/flows";

const KIND_TEXT = { deposit: "銀行", investment: "證券", credit: "信用卡" } as const;

/** 總覽的帳戶 一個帳戶一列 存款寫還沒交割的 信用卡寫未繳 有未繳的是橙色 */
export function AccountRows({ tiles, pending }: { tiles: readonly AccountTile[]; pending: readonly PendingSettlement[] }) {
  return (
    <ul className="fin-rows">
      {tiles.map((tile) => {
        const settling = tile.kind === "deposit" ? pending.filter((item) => item.accountId === tile.id) : [];
        const owed = tile.kind === "credit";
        return (
          <li key={tile.id} className="fin-row">
            <span className="min-w-0 font-semibold break-words text-ink">{tile.name}</span>
            <span className={`text-right font-semibold fin-num tabular-nums ${owed && tile.amount > 0 ? "fin-warn" : "text-ink"}`}>
              {owed ? `未繳 ${formatTwd(tile.amount)}` : formatTwd(tile.amount)}
            </span>
            <span className="text-sm text-ink-soft">{KIND_TEXT[tile.kind]}</span>
            {settling.length > 0 && (
              <span className="text-right text-sm text-ink fin-num tabular-nums">
                {settling.map((item) => (
                  <span key={item.date} className="block">
                    {formatSlashDate(item.date)} {item.amount < 0 ? "扣款" : "入帳"} {formatTwd(Math.abs(item.amount))}
                  </span>
                ))}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
