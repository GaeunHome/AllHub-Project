"use client";

import { useId, type ReactNode } from "react";
import { DeleteMenuItem } from "@/core/ui/delete-menu-item";
import { Dialog, useDialog } from "@/core/ui/dialog";
import { MoreMenu } from "@/core/ui/more-menu";
import type { DateKey } from "../../../lib/dates";
import { formatSignedTwd, formatTwd } from "../../../lib/money";
import type { HoldingView } from "../../account-details";
import { deleteHoldingAction } from "../../actions-investments";
import { averagePriceText, formatShares, formatSignedPercent, priceText } from "../../format";
import { toneClass, toneOf } from "../dashboard/quote-strip";
import type { AccountOption } from "../forms/options";
import { DialogMenuItem } from "../row-controls";
import { Ticker } from "../visuals";
import { BuySellForm, EditHoldingForm, SplitHoldingForm } from "./holding-forms";

type HoldingsProps = {
  holdings: HoldingView[];
  /** 買進扣款與賣出入帳能選的存款帳戶 */
  accounts: AccountOption[];
  today: DateKey;
  /** 表最下面的新增持股 */
  addTile?: ReactNode;
};

/**
 * 一個證券帳戶的持股是一張表 一檔一列 買進賣出在列上 修改 股票分割與刪除收在 ⋮
 * 寬螢幕照欄對齊 手機上名稱與市值一行 股數與收盤 損益一行 按鈕在下面
 */
export function Holdings({ holdings, accounts, today, addTile }: HoldingsProps) {
  return (
    <div className="card min-w-0 overflow-hidden p-0">
      <ul className="fin-holdings">
        <li aria-hidden="true" className="fin-holding fin-holding-head">
          <span>代號 名稱</span>
          <span>股數</span>
          <span>均價</span>
          <span>收盤</span>
          <span>市值</span>
          <span>損益</span>
          <span />
        </li>
        {holdings.map((holding) => (
          <HoldingRow key={holding.id} holding={holding} accounts={accounts} today={today} />
        ))}
      </ul>
      {addTile && <div className="flex border-t border-line px-2 py-1.5">{addTile}</div>}
    </div>
  );
}

type HoldingRowProps = Omit<HoldingsProps, "holdings" | "addTile"> & { holding: HoldingView };

/** 視窗放在選單外面 選單收起時才不會一起卸載 */
function HoldingRow({ holding, accounts, today }: HoldingRowProps) {
  const buy = useDialog();
  const sell = useDialog();
  const edit = useDialog();
  const split = useDialog();
  const nameId = useId();
  const label = `${holding.symbol} ${holding.name}`;
  const close = holding.priced && holding.closeCents !== null ? priceText(holding.closeCents) : null;
  // 沒有扣款的存款帳戶時不能買賣 伺服器也會擋
  const canTrade = accounts.length > 0;

  return (
    <li aria-labelledby={nameId} className="fin-holding">
      <span className="fin-holding-name">
        <Ticker symbol={holding.symbol} />
        <h3 id={nameId} className="min-w-0 font-semibold break-words text-ink">
          {holding.name}
        </h3>
      </span>
      <span className="fin-holding-shares">
        <span className="sr-only">股數 </span>
        {formatShares(holding.shares)}
      </span>
      <span className="fin-holding-average">
        <span className="sr-only">均價 </span>
        {averagePriceText(holding) ?? "—"}
      </span>
      <span className="fin-holding-close">
        <span className="fin-holding-label">收盤 </span>
        {close ?? "股價暫時無法讀取"}
      </span>
      <span className="fin-holding-value">
        <span className="sr-only">市值 </span>
        {formatTwd(holding.value)}
      </span>
      <span className={`fin-holding-profit ${holding.priced ? toneClass(toneOf(holding.profit)) : ""}`}>
        {holding.priced && (
          <>
            <span className="sr-only">損益 </span>
            {formatSignedTwd(holding.profit)}
            {holding.profitPercent !== null && <span className="block text-xs">{formatSignedPercent(holding.profitPercent)}</span>}
          </>
        )}
      </span>
      <span className="fin-holding-actions">
        {canTrade && (
          <button {...buy.triggerProps} aria-label={`買進：${label}`} className="btn-secondary btn-sm">
            買進
          </button>
        )}
        {canTrade && holding.shares > 0 && (
          <button {...sell.triggerProps} aria-label={`賣出：${label}`} className="btn-secondary btn-sm">
            賣出
          </button>
        )}
        <MoreMenu label={`「${label}」的選項`}>
          <DialogMenuItem trigger={edit.triggerProps} icon="pencil" label="修改股數與成本" />
          {holding.shares > 0 && <DialogMenuItem trigger={split.triggerProps} icon="percent" label="股票分割" />}
          <DeleteMenuItem
            action={deleteHoldingAction}
            fields={{ id: holding.id }}
            confirmMessage={`確定刪除「${label}」？買賣紀錄會留著，這一檔的定期定額會一起刪除。`}
            label="刪除"
            deletedMessage={`已刪除「${label}」`}
          />
        </MoreMenu>
      </span>
      <Dialog {...buy.dialogProps} title={`買進 ${label}`}>
        <BuySellForm side="buy" holding={holding} accounts={accounts} today={today} onDone={buy.done} onCancel={buy.close} />
      </Dialog>
      <Dialog {...sell.dialogProps} title={`賣出 ${label}`}>
        <BuySellForm side="sell" holding={holding} accounts={accounts} today={today} onDone={sell.done} onCancel={sell.close} />
      </Dialog>
      <Dialog {...edit.dialogProps} title={`修改 ${label}`} size="sm">
        <EditHoldingForm holding={holding} onDone={edit.done} onCancel={edit.close} />
      </Dialog>
      <Dialog {...split.dialogProps} title={`股票分割：${label}`} size="sm">
        <SplitHoldingForm holding={holding} onDone={split.done} onCancel={split.close} />
      </Dialog>
    </li>
  );
}
