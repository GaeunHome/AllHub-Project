import { ExternalImage } from "@/core/ui/external-image";
import type { StarrailCharacter } from "../../lib/characters";
import { Portrait } from "./sr-visuals";

/**
 * 立繪整張放進跟它一樣比例的舞台 左右邊就是舞台的邊 不放大裁切
 * 讀不到時改放頭像 再不行是屬性色底加名字
 */
export function CharacterStage({ character: c }: { character: StarrailCharacter }) {
  const portrait = <Portrait src={c.icon} name={c.name} element={c.element} />;
  return (
    <div className="sr-stage" data-rarity={c.rarity ?? undefined}>
      {/* fill 要父層是 relative 或 absolute 寬螢幕的舞台是 sticky 所以再包一層 */}
      <div className="absolute inset-0">{c.image ? <ExternalImage src={c.image} alt={c.name ?? ""} fill className="sr-stage-art" fallback={portrait} /> : portrait}</div>
    </div>
  );
}
