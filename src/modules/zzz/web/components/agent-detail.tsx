import type { CSSProperties } from "react";
import { externalAssetUrl } from "@/core/external-url";
import { ExternalImage } from "@/core/ui/external-image";
import { Icon } from "@/core/ui/icon";
import { InfoTip } from "@/core/ui/info-tip";
import type { AgentDetail, Disc, DiscGrade, DiscRating } from "../../lib/agents";
import { statIconOf } from "../../lib/game-icons";
import { ElementBadge, GameIcon, StatIcon, ZzzTitle } from "./zzz-visuals";

const SLOTS = [1, 2, 3, 4, 5, 6];

/**
 * 有百科的全身立繪時 寬螢幕左邊是全身的舞台 右邊依序是屬性 技能 音擎 驅動光碟
 * 只有戰績的胸像時照原本的兩欄 手機都照同樣的順序往下排
 */
export function AgentDetailView({ agent, fullPortrait = null }: { agent: AgentDetail; fullPortrait?: string | null }) {
  const name = agent.name ?? "代理人";
  return (
    <div className="page-stack">
      <header className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h1 className="text-3xl font-black tracking-wide text-ink">{name}</h1>
        <span className="flex items-center gap-1.5 text-ink">
          <ElementBadge tag={agent.element} size={22} decorative />
          {agent.element.name ?? "未知屬性"}
        </span>
        <span className="flex items-center gap-1.5 text-ink">
          <GameIcon tag={{ ...agent.profession, name: "" }} size={22} />
          {agent.profession.name ?? "未知職業"}
        </span>
        {agent.level !== null && <span className="zzz-lv">Lv.{agent.level}</span>}
        {agent.rank !== null && <Ranks rank={agent.rank} />}
      </header>
      {fullPortrait ? (
        <div className="zzz-detail-full">
          <Stage agent={agent} src={fullPortrait} />
          <div className="page-stack min-w-0">
            <StatsPanel agent={agent} />
            <SkillsPanel agent={agent} />
            <WeaponPanel agent={agent} />
            <DiscsPanel agent={agent} />
          </div>
        </div>
      ) : (
        <div className="zzz-detail">
          <div className="page-stack">
            <Portrait agent={agent} />
            <SkillsPanel agent={agent} />
            <WeaponPanel agent={agent} />
          </div>
          <div className="page-stack">
            <StatsPanel agent={agent} />
            <DiscsPanel agent={agent} />
          </div>
        </div>
      )}
    </div>
  );
}

function SkillsPanel({ agent }: { agent: AgentDetail }) {
  return (
    <section aria-labelledby="zzz-skills" className="zzz-panel">
      <ZzzTitle id="zzz-skills">技能</ZzzTitle>
      <ul className="zzz-skills">
        {agent.skills.map((skill) => (
          <li key={skill.type} className="zzz-skill">
            <span className="text-ink">{skill.label}</span>
            <span className="font-black text-zzz-yellow tabular-nums">Lv.{skill.level ?? "?"}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function StatsPanel({ agent }: { agent: AgentDetail }) {
  return (
    <section aria-labelledby="zzz-stats" className="zzz-panel">
      <ZzzTitle id="zzz-stats">代理人屬性</ZzzTitle>
      <dl className="zzz-stat-table">
        {agent.stats.map((stat) => (
          <div key={stat.name} className="zzz-stat-row">
            <dt className="flex items-center gap-2 text-ink-soft">
              <StatIcon icon={statIconOf(stat.name)} />
              {stat.name}
            </dt>
            <dd className="font-bold text-ink tabular-nums">{stat.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** 意象 解鎖的實心 沒解鎖的空心 共六個 */
function Ranks({ rank }: { rank: number }) {
  return (
    <span className="zzz-ranks" role="img" aria-label={`意象 ${rank}／6`}>
      {Array.from({ length: 6 }, (_, i) => (
        <span key={i} className="zzz-rank-dot" data-on={i < rank || undefined} />
      ))}
    </span>
  );
}

const paintingStyle = (agent: AgentDetail) => (agent.paintingColor ? ({ "--zzz-painting": agent.paintingColor } as CSSProperties) : undefined);

/** 戰績的胸像鋪在 vertical_painting_color 的底上 後面一行很淡的大名字 */
function Portrait({ agent }: { agent: AgentDetail }) {
  return (
    <div className="zzz-portrait" style={paintingStyle(agent)}>
      <span aria-hidden className="zzz-portrait-name">
        {agent.name}
      </span>
      <ExternalImage src={externalAssetUrl(agent.portrait)} alt="" fill loading="eager" className="object-cover" />
    </div>
  );
}

/** 百科的全身立繪是透明底 整張放進舞台不裁切 瀏覽器載入失敗時換回戰績的胸像 */
function Stage({ agent, src }: { agent: AgentDetail; src: string }) {
  const bust = <ExternalImage src={externalAssetUrl(agent.portrait)} alt="" fill loading="eager" className="zzz-stage-art" />;
  return (
    <div className="zzz-stage" style={paintingStyle(agent)}>
      <span aria-hidden className="zzz-portrait-name">
        {agent.name}
      </span>
      <ExternalImage src={externalAssetUrl(src)} alt="" fill loading="eager" className="zzz-stage-art" fallback={bust} />
    </div>
  );
}

function WeaponPanel({ agent }: { agent: AgentDetail }) {
  const weapon = agent.weapon;
  return (
    <section aria-labelledby="zzz-weapon" className="zzz-panel">
      <ZzzTitle id="zzz-weapon">音擎</ZzzTitle>
      {weapon ? (
        <>
          <div className="flex items-center gap-4">
            <ExternalImage src={externalAssetUrl(weapon.icon)} alt="" width={72} height={72} className="size-18 shrink-0 object-contain" />
            <div className="flex min-w-0 flex-col gap-1.5">
              <p className="truncate text-lg font-bold text-ink">{weapon.name ?? "音擎"}</p>
              <p className="flex flex-wrap items-center gap-1.5">
                {weapon.rarity && <span className="chip">{weapon.rarity} 級</span>}
                {weapon.level !== null && <span className="zzz-lv">Lv.{weapon.level}</span>}
                {weapon.refine !== null && <span className="chip">精煉 {weapon.refine}</span>}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {weapon.main && (
              <span className="zzz-pill">
                <StatIcon icon={statIconOf(weapon.main.name)} />
                {weapon.main.name} {weapon.main.value}
              </span>
            )}
            {weapon.sub && (
              <span className="chip">
                {weapon.sub.name} {weapon.sub.value}
              </span>
            )}
          </div>
          {weapon.effect && (
            <details className="disclosure text-sm">
              <summary>音擎效果{weapon.effectTitle ? `：${weapon.effectTitle}` : ""}</summary>
              <p className="leading-relaxed whitespace-pre-line text-ink">{weapon.effect}</p>
            </details>
          )}
        </>
      ) : (
        <p className="text-ink">沒有裝備音擎</p>
      )}
    </section>
  );
}

function DiscsPanel({ agent }: { agent: AgentDetail }) {
  const bySlot = new Map(agent.discs.map((disc) => [disc.slot, disc]));
  return (
    <section aria-labelledby="zzz-discs" className="zzz-panel">
      <ZzzTitle id="zzz-discs" actions={agent.rating ? <RatingSummary rating={agent.rating} /> : undefined}>
        驅動光碟
      </ZzzTitle>
      {agent.rating && agent.rating.effective.length > 0 && <p className="text-sm text-ink">有效詞條：{agent.rating.effective.join("、")}</p>}
      <ul className="zzz-discs">
        {SLOTS.map((slot) => (
          <li key={slot}>
            <DiscCard slot={slot} disc={bySlot.get(slot) ?? null} rated={agent.rating !== null} />
          </li>
        ))}
      </ul>
      {agent.sets.length > 0 && (
        <div className="stack">
          <h3 className="font-bold text-ink">套裝效果</h3>
          <ul className="flex flex-col gap-3">
            {agent.sets.map((set) => (
              <li key={set.name} className="flex flex-col gap-1">
                <p className="flex items-center gap-2 font-semibold text-ink">
                  {set.name}
                  <span className="chip tabular-nums">{set.count} 件</span>
                </p>
                {set.two && <SetEffect pieces={2} text={set.two} active={set.count >= 2} />}
                {set.four && <SetEffect pieces={4} text={set.four} active={set.count >= 4} />}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

function SetEffect({ pieces, text, active }: { pieces: number; text: string; active: boolean }) {
  return (
    <p className={active ? "text-sm leading-relaxed text-ink" : "text-sm leading-relaxed text-ink-soft"}>
      <span className={active ? "zzz-pill" : "chip"}>{pieces} 件{active ? "" : "（未生效）"}</span> {text}
    </p>
  );
}

/**
 * 跟星穹鐵道的遺器總評一樣寫等級字母 等級與分數是 HoYoLAB 自己算的
 * 認不得的等級格式不寫字母 只寫分數
 */
function RatingSummary({ rating }: { rating: DiscRating }) {
  return (
    <p className="flex items-center gap-2 text-ink">
      <span className="font-medium">總評</span>
      {rating.grade && <GradeMark grade={rating.grade} />}
      {rating.score !== null && <span className="font-bold tabular-nums">{rating.score.toFixed(1)} 分</span>}
      <InfoTip label="驅動光碟評分的說明">HoYoLAB 官方的評分{rating.hits !== null ? `，有效詞條命中 ${rating.hits} 次` : ""}</InfoTip>
    </p>
  );
}

/**
 * 寫法照 HoYoLAB 與社群工具 ER_S_Plus 是 S+ 最高的 SSS+ 多一頂皇冠
 * 顏色照代理人的等級色 S 以上都是 S 的橘色
 */
function GradeMark({ grade }: { grade: DiscGrade }) {
  const label = `${grade.rank}${grade.plus ? "+" : ""}`;
  return (
    <span className="zzz-grade" data-grade={grade.rank.at(0)} data-crown={grade.crown || undefined}>
      {grade.crown && <Icon name="crown" className="size-5" />}
      <span aria-hidden>{label}</span>
      <span className="sr-only">
        等級 {label}
        {grade.crown ? " 加皇冠" : ""}
      </span>
    </span>
  );
}

/** 主屬性一列有底色 副屬性的有效詞條加粗 強化過的寫 +N 有評分時每一片寫有效詞條命中幾次 */
function DiscCard({ slot, disc, rated }: { slot: number; disc: Disc | null; rated: boolean }) {
  const label = String(slot).padStart(2, "0");
  if (!disc) {
    return (
      <div className="zzz-disc">
        <span className="zzz-disc-slot">{label}</span>
        <p className="text-ink">沒有裝備</p>
      </div>
    );
  }
  return (
    <div className="zzz-disc">
      <div className="flex items-center gap-2.5">
        <span className="zzz-disc-slot">{label}</span>
        <ExternalImage src={externalAssetUrl(disc.icon)} alt="" width={40} height={40} className="size-10 shrink-0 object-contain" />
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="line-clamp-2 text-sm leading-snug font-semibold break-words text-ink">{disc.setName ?? disc.name ?? "驅動光碟"}</span>
          <span className="text-xs text-ink-soft tabular-nums">
            {disc.rarity ?? "?"} 級 Lv.{disc.level ?? "?"}
          </span>
        </div>
        {rated && (
          <span className="zzz-disc-score" title={`有效詞條命中 ${disc.hits} 次`}>
            <span aria-hidden>{disc.hits}</span>
            <span className="sr-only">有效詞條命中 {disc.hits} 次</span>
          </span>
        )}
      </div>
      {disc.main && (
        <p className="zzz-disc-main">
          <span className="flex min-w-0 items-center gap-1.5">
            <StatIcon icon={statIconOf(disc.main.name)} />
            {disc.main.name}
          </span>
          <span className="shrink-0 tabular-nums">{disc.main.value}</span>
        </p>
      )}
      <ul className="flex flex-col gap-1">
        {/* 生命值這類的固定值與百分比名稱一樣 key 用位置 */}
        {disc.subs.map((sub, index) => (
          <li key={index} className="zzz-disc-sub" data-valid={sub.valid || undefined}>
            {/* 英文的名稱很長 換行時 +N 跟在名稱後面 數值不換行 */}
            <span className="min-w-0">
              {sub.name}
              {sub.upgrades > 0 && (
                <span className="zzz-disc-hits" title={`強化 ${sub.upgrades} 次`}>
                  +{sub.upgrades}
                </span>
              )}
            </span>
            <span className="shrink-0 tabular-nums">{sub.value}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
