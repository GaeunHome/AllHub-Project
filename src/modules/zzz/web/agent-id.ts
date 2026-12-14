/** 代理人 id 會成為快取 key 與送給 HoYoLAB 的參數 只收 integer 範圍內的正整數 */
export function parseAgentId(raw: string): number | null {
  if (!/^[1-9]\d{0,9}$/.test(raw)) return null;
  const id = Number(raw);
  return id <= 2_147_483_647 ? id : null;
}
