// Japanese messages of the spectator presentation features; the type forces the same keys as English.
import type { SPECTATOR_EN } from "./spectator-en";

/** Japanese spectator message table, merged into the main table. */
export const SPECTATOR_JA: Record<keyof typeof SPECTATOR_EN, string> = {
  optFrontPulse: "前線アニメーション",
  cinemaButton: "シネマ",
  cinemaTitle: "シネマカメラ: 前線・首都・見出しを自動で巡回します (V)",
  cinemaFront: "前線: {0} 対 {1}",
  cinemaCapital: "{0}の首都が脅かされている",
  cinemaGiant: "最大の国 {0}",
  cinemaOverview: "世界全体",
};
