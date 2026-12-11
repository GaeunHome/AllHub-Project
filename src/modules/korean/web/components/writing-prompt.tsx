import { Fragment } from "react";
import { groupDigits } from "@/core/number";
import { chartAsk, findWritingType, type ChartPrompt, type EssayPrompt, type FillPrompt, type WritingChart, type WritingPrompt } from "../../lib/writing-rules";

/** 考卷上的說明 53 題把主題放進去 */
export function PromptAsk({ prompt }: { prompt: WritingPrompt }) {
  const ask = prompt.type === 53 ? chartAsk(prompt.topic) : findWritingType(prompt.type)!.ask;
  return (
    <p className="kr-wr-ask" lang="ko">
      <b>{prompt.type}.</b> {ask}
    </p>
  );
}

/** 短文裡的 (㉠) (㉡) 換成考卷上的空格 */
function withBlanks(line: string) {
  return line.split(/\((㉠|㉡)\)/).map((part, i) =>
    i % 2 === 1 ? (
      <span key={i} className="kr-wr-blank">
        ( {part} )
      </span>
    ) : (
      <Fragment key={i}>{part}</Fragment>
    ),
  );
}

/** 署名或發公告的單位 照信與公告的寫法靠右 */
const isSignature = (prompt: FillPrompt, line: string, index: number) => prompt.type === 51 && index === prompt.passage.length - 1 && !line.includes("(") && [...line].length <= 14;

/** 51 是電子郵件 公告與訊息 照考卷框起來 52 是一段說明文 */
export function FillPassage({ prompt }: { prompt: FillPrompt }) {
  return (
    <div className="kr-wr-mail" data-form={prompt.form} lang="ko">
      {prompt.title && (
        <div className="kr-wr-mail-head" data-form={prompt.form}>
          {prompt.form === "email" && <b>제목</b>}
          <span>{prompt.title}</span>
        </div>
      )}
      <div className="kr-wr-mail-body">
        {prompt.passage.map((line, i) => (
          <p key={i} className={isSignature(prompt, line, i) ? "text-right" : undefined}>
            {withBlanks(line)}
          </p>
        ))}
      </div>
    </div>
  );
}

/** 54 題的方框 說明加上要回答的問題 */
export function EssayBox({ prompt }: { prompt: EssayPrompt }) {
  return (
    <div className="kr-wr-essay-box" lang="ko">
      <p>{prompt.intro}</p>
      <ul>
        {prompt.questions.map((question) => (
          <li key={question}>{question}</li>
        ))}
      </ul>
    </div>
  );
}

/** 53 題的圖表與方框 */
export function ChartFigure({ prompt }: { prompt: ChartPrompt }) {
  return (
    <div className="stack gap-3" lang="ko">
      {prompt.charts.map((chart) => (
        <figure key={chart.title} className="kr-wr-figure">
          <div className="kr-wr-figure-top">
            <span className="kr-wr-figure-title">{chart.title}</span>
            <span className="kr-wr-unit">단위: {chart.unit}</span>
          </div>
          {chart.series.length > 1 && <ChartKey chart={chart} />}
          <ChartSvg chart={chart} />
        </figure>
      ))}
      {(prompt.boxes ?? []).map((box) => (
        <div key={box.title} className="kr-wr-box">
          <b>{box.title}</b>
          <ul>
            {box.lines.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

function ChartKey({ chart }: { chart: WritingChart }) {
  return (
    <p className="kr-wr-chart-key">
      {chart.series.map((series, i) => (
        <span key={series.name}>
          <svg viewBox="0 0 30 12" aria-hidden="true">
            {chart.kind === "line" ? (
              <>
                <line x1="1" y1="6" x2="29" y2="6" className={`kr-wr-l${i}`} />
                <circle cx="15" cy="6" r="3.5" className={`kr-wr-m${i}`} />
              </>
            ) : (
              <rect x="8" y="1" width="14" height="10" className={`kr-wr-b${i}`} />
            )}
          </svg>
          {series.name}
        </span>
      ))}
    </p>
  );
}

const VIEW = { width: 320, height: 190, left: 34, right: 12, top: 18, bottom: 28 };

/** 刻度 間隔取 1 2 5 乘 10 的次方 最多五格 刻度都是整數 */
export function chartScale(value: number): { max: number; step: number } {
  if (value <= 0) return { max: 1, step: 1 };
  const power = Math.max(1, 10 ** Math.floor(Math.log10(value / 5)));
  const step = [1, 2, 5, 10].map((m) => m * power).find((m) => Math.ceil(value / m) <= 5) ?? 10 * power;
  return { max: Math.ceil(value / step) * step, step };
}

/** 自己畫的長條圖與折線圖 數字直接標在上面 跟考卷一樣 */
function ChartSvg({ chart }: { chart: WritingChart }) {
  const { max, step } = chartScale(Math.max(...chart.series.flatMap((series) => series.values)));
  const plotW = VIEW.width - VIEW.left - VIEW.right;
  const plotH = VIEW.height - VIEW.top - VIEW.bottom;
  const slot = plotW / chart.labels.length;
  const xOf = (i: number) => VIEW.left + slot * (i + 0.5);
  const yOf = (value: number) => VIEW.top + plotH * (1 - value / max);
  const ticks = Array.from({ length: Math.round(max / step) + 1 }, (_, n) => n * step);
  const summary = `${chart.title} 단위 ${chart.unit} ${chart.series.map((series) => `${series.name} ${chart.labels.map((label, i) => `${label} ${groupDigits(series.values[i])}`).join(" ")}`).join(" ")}`;
  const barWidth = Math.min(28, (slot * 0.7) / chart.series.length);
  return (
    <svg className="kr-wr-chart" viewBox={`0 0 ${VIEW.width} ${VIEW.height}`} role="img" aria-label={summary}>
      {ticks.map((tick) => (
        <g key={tick}>
          <line x1={VIEW.left} x2={VIEW.width - VIEW.right} y1={yOf(tick)} y2={yOf(tick)} className={tick === 0 ? "kr-wr-axis" : "kr-wr-grid"} />
          <text x={VIEW.left - 5} y={yOf(tick) + 3.5} textAnchor="end" className="kr-wr-tick">
            {groupDigits(tick)}
          </text>
        </g>
      ))}
      {chart.labels.map((label, i) => (
        <text key={label} x={xOf(i)} y={VIEW.height - 9} textAnchor="middle">
          {label}
        </text>
      ))}
      {chart.kind === "line"
        ? chart.series.map((series, s) => (
            <g key={series.name}>
              <polyline points={series.values.map((value, i) => `${xOf(i)},${yOf(value)}`).join(" ")} className={`kr-wr-l${s}`} />
              {series.values.map((value, i) => (
                <g key={i}>
                  <circle cx={xOf(i)} cy={yOf(value)} r="3.5" className={`kr-wr-m${s}`} />
                  <text x={xOf(i)} y={yOf(value) + (s === 0 ? -8 : 15)} textAnchor="middle" className="kr-wr-val">
                    {groupDigits(value)}
                  </text>
                </g>
              ))}
            </g>
          ))
        : chart.series.map((series, s) =>
            series.values.map((value, i) => {
              const x = xOf(i) - (barWidth * chart.series.length) / 2 + barWidth * s;
              return (
                <g key={`${series.name}-${i}`}>
                  <rect x={x + 1} y={yOf(value)} width={barWidth - 2} height={Math.max(0, yOf(0) - yOf(value))} className={`kr-wr-b${s}`} />
                  <text x={x + barWidth / 2} y={yOf(value) - 4} textAnchor="middle" className="kr-wr-val">
                    {groupDigits(value)}
                  </text>
                </g>
              );
            }),
          )}
    </svg>
  );
}
