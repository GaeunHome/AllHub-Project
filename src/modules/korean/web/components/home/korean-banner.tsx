import type { ReactNode } from "react";

const H = 140;
const W = 1200;

/** 韓紙 遠山 朱紅的太陽與屋簷 自己畫的裝飾 不帶資訊 寬螢幕看得到整排山 手機只看得到右邊的屋簷 */
function RoofArt() {
  const y = (ratio: number) => H * ratio;
  return (
    <svg className="kr-art" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMaxYMax slice" aria-hidden="true">
      <rect width={W} height={H} className="kr-art-paper" />
      <path
        className="kr-art-peak"
        d={`M0 ${H} L0 ${y(0.8)} Q70 ${y(0.5)} 130 ${y(0.76)} Q200 ${y(0.34)} 270 ${y(0.74)} Q340 ${y(0.42)} 410 ${y(0.76)} Q480 ${y(0.3)} 560 ${y(0.72)} Q640 ${y(0.5)} 700 ${y(0.76)} Q770 ${y(0.36)} 840 ${y(0.74)} Q940 ${y(0.4)} 1010 ${y(0.76)} Q1080 ${y(0.3)} 1160 ${y(0.72)} Q1185 ${y(0.6)} ${W} ${y(0.66)} L${W} ${H} Z`}
      />
      <circle className="kr-art-sun" cx="1070" cy={y(0.3)} r={y(0.13)} />
      <rect className="kr-art-roof" x="992" y={y(0.52)} width="176" height={y(0.06)} rx="2" />
      <path className="kr-art-roof" d={`M926 ${y(0.72)} Q952 ${y(0.82)} 998 ${y(0.8)} L1162 ${y(0.8)} Q1208 ${y(0.82)} 1234 ${y(0.72)} L1188 ${y(0.58)} L972 ${y(0.58)} Z`} />
      <rect className="kr-art-wall" x="1004" y={y(0.8)} width="152" height={y(0.2)} />
      <path className="kr-art-line" d={`M1040 ${y(0.8)} V${H} M1120 ${y(0.8)} V${H}`} />
    </svg>
  );
}

export function KoreanBanner({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <header className="kr-banner">
      <RoofArt />
      <div className="flex min-w-0 flex-col gap-1">
        <h1 className="kr-heading text-2xl text-ink sm:text-3xl">{title}</h1>
        <p className="font-semibold text-ink">
          <span lang="ko" className="kr-display">
            오늘도 한 걸음
          </span>{" "}
          今天也前進一步
        </p>
      </div>
      {children}
    </header>
  );
}
