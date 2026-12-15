"use client";

import type { Jamo } from "../../../lib/hangul";
import { useKoreanVoice } from "../../speech";
import { useSay } from "../speak-button";

export type JamoTile = Jamo & { say: string };

/** 字母格 點了念它的代表音節 單獨念字母時語音會念成名稱 */
export function JamoTiles({ tiles, label }: { tiles: JamoTile[]; label: string }) {
  const say = useSay(useKoreanVoice());
  return (
    <div role="group" aria-label={label} className="kr-jamo-grid">
      {tiles.map((tile) => (
        <button key={tile.jamo} type="button" className="kr-jamo" aria-label={`${tile.jamo} 念 ${tile.say}`} onClick={() => say(tile.say)}>
          <b lang="ko">{tile.jamo}</b>
          <span className="kr-jamo-rom">{tile.rom}</span>
          <span lang="ko" className="kr-jamo-name">
            {tile.name ?? tile.say}
          </span>
        </button>
      ))}
    </div>
  );
}

/** 收音的代表音 點了念 아 加上那個收音 */
export function FinalSounds({ rows }: { rows: { sound: string; say: string; spellings: string[] }[] }) {
  const say = useSay(useKoreanVoice());
  return (
    <div className="kr-finals">
      {rows.map((row) => (
        <button key={row.sound} type="button" className="kr-final cursor-pointer" aria-label={`[${row.sound}] 念 ${row.say}`} onClick={() => say(row.say)}>
          <b lang="ko">[{row.sound}]</b>
          <span lang="ko">{row.spellings.join(" ")}</span>
        </button>
      ))}
    </div>
  );
}
