import type { ReactNode } from "react";
import { SHEET_COLS, findWritingType, layoutSheet, lengthState, type WritingTypeId } from "../../../lib/writing-rules";

/** 照考卷的原稿紙排出來給考生看 一列 20 格 字數範圍的那幾列淡綠底 每 100 字在右邊寫第幾字 */
export function ManuscriptSheet({ text, type }: { text: string; type: WritingTypeId }) {
  const cells = layoutSheet(text);
  const range = findWritingType(type)?.range ?? [0, 0];
  const rows = Math.max(Math.ceil(range[1] / SHEET_COLS), Math.ceil(cells.length / SHEET_COLS));
  return (
    <div className="kr-wr-sheet" aria-hidden="true">
      <div className="kr-wr-sheet-rows">
        {Array.from({ length: rows }, (_, r) => {
          const start = r * SHEET_COLS;
          const end = start + SHEET_COLS;
          return (
            <div key={r} className="kr-wr-row" data-mark={end % 100 === 0 ? end : undefined} data-zone={start >= range[0] && end <= range[1] ? "" : undefined}>
              {Array.from({ length: SHEET_COLS }, (_, c) => {
                const cell = cells[start + c];
                return (
                  <span key={c} className="kr-wr-cell" data-k={cell?.kind}>
                    {cell?.text}
                    {cell?.tail && <span className="kr-wr-tail">{cell.tail}</span>}
                  </span>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** 原稿紙的圖例 */
export function SheetLegend({ type }: { type: WritingTypeId }) {
  const range = findWritingType(type)?.range;
  return (
    <p className="kr-wr-legend">
      <span>
        <i className="kr-wr-sw" data-k="indent" />
        段落開頭空一格
      </span>
      <span>
        <i className="kr-wr-sw" data-k="alnum">
          20
        </i>
        數字與英文兩個一格
      </span>
      {range && (
        <span>
          <i className="kr-wr-sw" data-zone="" />
          {range[0]}–{range[1]} 字的範圍
        </span>
      )}
    </p>
  );
}

/** 字數條的刻度比上限多 40 字 超過的也看得到 */
const METER_EXTRA = 40;

/** 作答時上面那一條 字數 還差幾字 進度條 右邊放時間與交卷 */
export function CountBar({ type, count, children }: { type: WritingTypeId; count: number; children: ReactNode }) {
  const range = findWritingType(type)?.range;
  if (!range) return null;
  const state = lengthState(type, count);
  const scale = range[1] + METER_EXTRA;
  const need = state === "short" ? `還差 ${range[0] - count} 字` : state === "ok" ? "在範圍內" : `超過 ${count - range[1]} 字`;
  return (
    <div className="kr-wr-bar" data-state={state}>
      <p className="kr-wr-count-line">
        <b>{count}</b>
        <span>
          字 / {range[0]}–{range[1]} 字
        </span>
        <span className="kr-wr-need">{need}</span>
      </p>
      <div className="kr-wr-meter" aria-hidden="true">
        <span className="kr-wr-meter-band" style={{ left: `${(range[0] / scale) * 100}%`, width: `${((range[1] - range[0]) / scale) * 100}%` }} />
        <span className="kr-wr-meter-fill" style={{ width: `${Math.min(count / scale, 1) * 100}%` }} />
      </div>
      {children}
    </div>
  );
}
