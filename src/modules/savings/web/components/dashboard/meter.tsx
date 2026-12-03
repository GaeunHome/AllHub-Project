/**
 * 細長條 數字另外寫成文字 長條只是畫面
 * 超過 100% 畫滿 over 是超過預算 畫成紅色 其他一律中性
 */
export function Meter({ percent, over = false, className = "" }: { percent: number; over?: boolean; className?: string }) {
  const width = Math.min(100, Math.max(0, percent));
  return (
    <span aria-hidden="true" className={`fin-meter ${className}`.trim()} data-over={over ? "" : undefined}>
      <span style={{ width: `${width}%` }} />
    </span>
  );
}
