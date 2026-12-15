import type { PictureItem, PictureProp, TopikPicture } from "../../../lib/topik-rules";

// 看圖題的插圖 自己畫的向量圖 不載入外部圖片 線條用字色 填色用主題的變數 深色模式跟著換
// 寫題的人用 JSON 組 從左到右五格 照列出的順序由後往前畫

const SLOT_X = [24, 62, 100, 138, 176];
const GROUND = 122;
const STROKE = { stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round" } as const;

type Facing = 1 | -1;

type PersonItem = Extract<PictureItem, { el: "man" | "woman" }>;
type ThingItem = Extract<PictureItem, { el: "table" | "chair" | "shelf" | "bus" | "tree" }>;
type PropItem = Extract<PictureItem, { el: PictureProp }>;

const isPerson = (item: PictureItem): item is PersonItem => item.el === "man" || item.el === "woman";
const isThing = (item: PictureItem): item is ThingItem => ["table", "chair", "shelf", "bus", "tree"].includes(item.el);

const slotX = (at: number) => SLOT_X[Math.min(Math.max(Math.round(at), 0), SLOT_X.length - 1)];

function Scene({ picture }: { picture: TopikPicture }) {
  if (picture.scene === "indoor") {
    return (
      <g>
        <rect className="kr-pic-wall" x="0" y="0" width="200" height={GROUND} />
        <rect className="kr-pic-floor" x="0" y={GROUND} width="200" height="18" />
        <rect className="kr-pic-window" x="146" y="14" width="40" height="30" rx="2" {...STROKE} />
        <path d="M166 14 V44 M146 29 H186" {...STROKE} fill="none" />
      </g>
    );
  }
  return (
    <g>
      <rect className="kr-pic-sky" x="0" y="0" width="200" height={GROUND} />
      <rect className="kr-pic-ground" x="0" y={GROUND} width="200" height="18" />
      {picture.rain ? (
        <g>
          <path className="kr-pic-cloud" d="M30 26 a10 10 0 0 1 18 -6 a12 12 0 0 1 22 4 a8 8 0 0 1 0 16 h-38 a7 7 0 0 1 -2 -14 z" {...STROKE} />
          <path className="kr-pic-cloud" d="M120 22 a10 10 0 0 1 18 -6 a12 12 0 0 1 22 4 a8 8 0 0 1 0 16 h-38 a7 7 0 0 1 -2 -14 z" {...STROKE} />
          <path className="kr-pic-rain" d="M14 52 l-4 9 M40 60 l-4 9 M66 50 l-4 9 M92 64 l-4 9 M118 52 l-4 9 M144 62 l-4 9 M170 50 l-4 9 M192 64 l-4 9 M26 84 l-4 9 M80 88 l-4 9 M132 86 l-4 9 M186 90 l-4 9" fill="none" />
        </g>
      ) : (
        <circle className="kr-pic-sun" cx="178" cy="22" r="10" {...STROKE} />
      )}
    </g>
  );
}

/** 拿在手上的東西 hx hy 是手的位置 */
function HeldProp({ prop, hx, hy, f }: { prop: PictureProp; hx: number; hy: number; f: Facing }) {
  if (prop === "book")
    return (
      <g>
        <path className="kr-pic-book" d={`M${hx} ${hy - 7} l-9 -2 v12 l9 2 z M${hx} ${hy - 7} l9 -2 v12 l-9 2 z`} {...STROKE} />
      </g>
    );
  if (prop === "cup")
    return (
      <g>
        <rect className="kr-pic-cup" x={hx - 4} y={hy - 9} width="8" height="10" rx="1.5" {...STROKE} />
        <path d={`M${hx + 4 * f} ${hy - 7} q${4 * f} 2 0 5`} {...STROKE} fill="none" />
      </g>
    );
  if (prop === "bag")
    return (
      <g>
        <path d={`M${hx - 4} ${hy + 2} q4 -7 8 0`} {...STROKE} fill="none" />
        <rect className="kr-pic-bag" x={hx - 7} y={hy + 2} width="14" height="12" rx="2" {...STROKE} />
      </g>
    );
  if (prop === "phone") return <rect className="kr-pic-phone" x={hx - 2.5} y={hy - 5} width="5" height="10" rx="1" {...STROKE} />;
  return (
    <g>
      <path d={`M${hx} ${hy + 6} V${hy - 36}`} {...STROKE} fill="none" />
      <path className="kr-pic-umbrella" d={`M${hx - 30} ${hy - 30} Q${hx} ${hy - 66} ${hx + 30} ${hy - 30} Q${hx + 15} ${hy - 36} ${hx} ${hy - 30} Q${hx - 15} ${hy - 36} ${hx - 30} ${hy - 30} z`} {...STROKE} />
      <path d={`M${hx} ${hy + 6} q0 4 ${-4 * f} 4`} {...STROKE} fill="none" />
    </g>
  );
}

/** 一個人 坐著的連椅子一起畫 拿手機的手舉到耳邊 撐傘的手舉高 */
function Person({ item, f }: { item: PersonItem; f: Facing }) {
  const cx = slotX(item.at);
  const sit = item.pose === "sit";
  const walk = item.pose === "walk";
  const top = sit ? 12 : 0;
  const head = 62 + top;
  const shoulder = 74 + top;
  const hip = sit ? 104 : item.el === "man" ? 98 : 104;
  const woman = item.el === "woman";
  const hold = item.hold;
  const hand =
    hold === "phone"
      ? { x: cx + f * 10, y: head }
      : hold === "umbrella"
        ? { x: cx + f * 14, y: shoulder - 2 }
        : hold === "bag"
          ? { x: cx + f * 13, y: hip - 4 }
          : hold
            ? { x: cx + f * 19, y: shoulder + 12 }
            : null;
  return (
    <g>
      {sit && (
        <g className="kr-pic-chair">
          <path d={`M${cx - f * 11} ${shoulder} V${GROUND} M${cx - f * 11} 106 H${cx + f * 13} M${cx + f * 11} 106 V${GROUND}`} {...STROKE} fill="none" strokeWidth={2.4} />
        </g>
      )}
      {/* 腳 */}
      {sit ? (
        <path d={`M${cx - 3} ${hip} H${cx + f * 15} V${GROUND} M${cx + 3} ${hip - 2} H${cx + f * 17} V${GROUND}`} {...STROKE} fill="none" strokeWidth={3.2} />
      ) : walk ? (
        <path d={`M${cx - 2} ${hip} L${cx - 10} ${GROUND} M${cx + 2} ${hip} L${cx + 10} ${GROUND}`} {...STROKE} fill="none" strokeWidth={3.2} />
      ) : (
        <path d={`M${cx - 5} ${hip} V${GROUND} M${cx + 5} ${hip} V${GROUND}`} {...STROKE} fill="none" strokeWidth={3.2} />
      )}
      {/* 身體 女子是洋裝 男子是上衣 */}
      {woman ? (
        <path className="kr-pic-cloth-w" d={`M${cx - 8} ${shoulder - 2} H${cx + 8} L${cx + 13} ${hip} H${cx - 13} Z`} {...STROKE} />
      ) : (
        <rect className="kr-pic-cloth-m" x={cx - 10} y={shoulder - 2} width="20" height={hip - shoulder + 2} rx="3" {...STROKE} />
      )}
      {/* 後面那隻手垂著 前面那隻手看拿什麼 */}
      <path d={`M${cx - f * 8} ${shoulder} L${cx - f * 12} ${shoulder + 22}`} {...STROKE} fill="none" strokeWidth={2.6} />
      <path d={hand ? `M${cx + f * 8} ${shoulder} L${hand.x} ${hand.y + (hold === "phone" ? 4 : 0)}` : `M${cx + f * 8} ${shoulder} L${cx + f * 12} ${shoulder + 22}`} {...STROKE} fill="none" strokeWidth={2.6} />
      {/* 頭 頭髮 眼睛 */}
      <circle className="kr-pic-skin" cx={cx} cy={head} r="9" {...STROKE} />
      {woman ? (
        <path className="kr-pic-hair" d={`M${cx - 9.5} ${head} A9.5 9.5 0 0 1 ${cx + 9.5} ${head} L${cx + 10.5} ${head + 13} Q${cx + 7} ${head + 9} ${cx + 6} ${head + 1} Q${cx} ${head - 5} ${cx - 6} ${head + 1} Q${cx - 7} ${head + 9} ${cx - 10.5} ${head + 13} Z`} />
      ) : (
        <path className="kr-pic-hair" d={`M${cx - 9.5} ${head} A9.5 9.5 0 0 1 ${cx + 9.5} ${head} Q${cx} ${head - 6} ${cx - 9.5} ${head} Z`} />
      )}
      <circle className="kr-pic-eye" cx={cx + f * 4} cy={head + 1} r="1.3" />
      {hold && hand && <HeldProp prop={hold} hx={hand.x} hy={hand.y} f={f} />}
    </g>
  );
}

/** 放在桌上 書架上或地上的東西 */
function LooseProp({ item }: { item: PropItem }) {
  const x = slotX(item.at);
  const base = item.on === "table" ? 92 : item.on === "shelf" ? 50 : GROUND;
  if (item.el === "cup") return <HeldProp prop="cup" hx={x} hy={base} f={1} />;
  if (item.el === "book") return <rect className="kr-pic-book" x={x - 9} y={base - 5} width="18" height="5" rx="1" {...STROKE} />;
  if (item.el === "phone") return <rect className="kr-pic-phone" x={x - 6} y={base - 3} width="12" height="3" rx="1" {...STROKE} />;
  if (item.el === "bag") return <HeldProp prop="bag" hx={x} hy={base - 14} f={1} />;
  return (
    <g>
      <path className="kr-pic-umbrella" d={`M${x - 3} ${base - 4} L${x} ${base - 34} L${x + 4} ${base - 4} z`} {...STROKE} />
      <path d={`M${x} ${base - 4} V${base}`} {...STROKE} fill="none" />
    </g>
  );
}

// 桌子比一格寬 放在最左或最右格時往內收 外框線才不會被圖框切掉
const TABLE_HALF = 24;
const tableX = (at: number) => Math.min(Math.max(slotX(at), TABLE_HALF + 2), 200 - TABLE_HALF - 2);

function Thing({ item }: { item: ThingItem }) {
  const x = item.el === "table" ? tableX(item.at) : slotX(item.at);
  if (item.el === "table")
    return (
      <g>
        <rect className="kr-pic-wood" x={x - 24} y="92" width="48" height="5" rx="1" {...STROKE} />
        <path d={`M${x - 19} 97 V${GROUND} M${x + 19} 97 V${GROUND}`} {...STROKE} fill="none" strokeWidth={2.4} />
      </g>
    );
  if (item.el === "chair") return <path d={`M${x - 10} 86 V${GROUND} M${x - 10} 106 H${x + 12} V${GROUND}`} {...STROKE} fill="none" strokeWidth={2.4} />;
  if (item.el === "shelf")
    return (
      <g>
        <rect className="kr-pic-wood" x={x - 20} y="50" width="40" height={GROUND - 50} rx="1" {...STROKE} />
        <path d={`M${x - 20} 74 H${x + 20} M${x - 20} 98 H${x + 20}`} {...STROKE} fill="none" />
        {[56, 80, 104].map((y) => (
          <g key={y}>
            <rect className="kr-pic-book" x={x - 15} y={y} width="5" height="18" {...STROKE} strokeWidth={1.2} />
            <rect className="kr-pic-cup" x={x - 9} y={y + 2} width="5" height="16" {...STROKE} strokeWidth={1.2} />
            <rect className="kr-pic-umbrella" x={x - 3} y={y} width="5" height="18" {...STROKE} strokeWidth={1.2} />
          </g>
        ))}
      </g>
    );
  if (item.el === "tree")
    return (
      <g>
        <rect className="kr-pic-wood" x={x - 3} y="90" width="6" height={GROUND - 90} {...STROKE} />
        <circle className="kr-pic-leaf" cx={x} cy="74" r="20" {...STROKE} />
      </g>
    );
  return (
    <g>
      <rect className="kr-pic-bus" x={x - 26} y="72" width="84" height="42" rx="6" {...STROKE} />
      {[0, 1, 2, 3].map((i) => (
        <rect key={i} className="kr-pic-window" x={x - 20 + i * 18} y="78" width="14" height="13" rx="1.5" {...STROKE} strokeWidth={1.4} />
      ))}
      <rect className="kr-pic-window" x={x + 46} y="78" width="8" height="30" rx="1.5" {...STROKE} strokeWidth={1.4} />
      <circle cx={x - 10} cy="116" r="6" fill="currentColor" />
      <circle cx={x + 42} cy="116" r="6" fill="currentColor" />
    </g>
  );
}

/** 沒寫朝向的人面向畫面中間 */
const facingOf = (item: PersonItem): Facing => (item.face ? (item.face === "right" ? 1 : -1) : slotX(item.at) < 100 ? 1 : -1);

export function TopikPictureView({ picture, className }: { picture: TopikPicture; className?: string }) {
  return (
    <svg viewBox="0 0 200 140" role="img" aria-label={picture.alt} className={className ? `kr-pic ${className}` : "kr-pic"}>
      <Scene picture={picture} />
      {picture.items.map((item, i) => (isPerson(item) ? <Person key={i} item={item} f={facingOf(item)} /> : isThing(item) ? <Thing key={i} item={item} /> : <LooseProp key={i} item={item as PropItem} />))}
    </svg>
  );
}
