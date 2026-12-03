import { formatTwd } from "../../../lib/money";
import type { AccountTile } from "../../overview-view";
import { ACCOUNT_TILES } from "../dashboard/layout";

/** 總覽的帳戶小卡 信用卡畫成帳戶頁那張卡的卡面 寫未繳 */
export function AccountTileGrid({ tiles }: { tiles: readonly AccountTile[] }) {
  return (
    <ul className={ACCOUNT_TILES}>
      {tiles.map((tile) =>
        tile.cardStyle ? (
          <li key={tile.id} data-style={tile.cardStyle} className={`fin-face fin-metal-${tile.cardStyle} relative flex min-w-0 flex-col gap-1 rounded-xl px-4 py-3.5`}>
            <span aria-hidden="true" className="fin-face-shine" />
            <span className="relative flex flex-wrap gap-x-1.5 text-sm font-semibold">
              <span className="break-words">{tile.name}</span>
              <span>未繳</span>
            </span>
            <span className="relative text-lg font-semibold tabular-nums">{formatTwd(tile.amount)}</span>
          </li>
        ) : (
          <li key={tile.id} className="flex min-w-0 flex-col gap-1 rounded-xl border border-line bg-surface-muted px-4 py-3.5">
            <span className="text-sm font-semibold break-words text-ink">{tile.name}</span>
            <span className="text-lg font-semibold text-ink tabular-nums">{formatTwd(tile.amount)}</span>
          </li>
        ),
      )}
    </ul>
  );
}
