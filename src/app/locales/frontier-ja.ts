// Japanese UI messages for frontier lands, colonies, expeditions, pirates and sea power.
import type { FRONTIER_EN_MESSAGES } from "./frontier-en";

/** Japanese frontier message table. */
export const FRONTIER_JA_MESSAGES: Record<keyof typeof FRONTIER_EN_MESSAGES, string> = {
  frWild: "未開拓地: {0}",
  frWildUnknown: "未踏: まだどの国も発見していない",
  frWildKnown: "{0}か国が発見済み · 先住民 {1}% · 豊かさ {2}/5",
  frColonyHere: "{1}の植民地{0} · レベル{2}",
  frHavenHere: "海賊の拠点: {0} · 艦隊 {1}",
  frColonies: "植民地",
  frColonyLine: "レベル{0} · 忠誠 {1}/100 · 自治 {2}/100 · 上納 {3}",
  frExpeditions: "航海中の探検隊",
  frExpeditionLine: "{0}へ向かう · 航程の{1}%",
  frSeaPower: "海軍力",
  frSeaPowerLine: "軍艦{0}隻相当",
  frRulesWaves: "制海権を握る",
  frPirates: "海賊の拠点",
  frPirateLine: "{1}の{0} · 艦隊 {2} · 襲撃{3}回",
};
