// Japanese messages of the spectator presentation features; the type forces the same keys as English.
import type { SPECTATOR_EN } from "./spectator-en";

/** Japanese spectator message table, merged into the main table. */
export const SPECTATOR_JA: Record<keyof typeof SPECTATOR_EN, string> = {
  optFrontPulse: "前線アニメーション",
  optIdleCinema: "放置したらシネマカメラを自動開始",
  cinemaButton: "シネマ",
  cinemaTitle: "シネマカメラ: 前線・首都・見出しを自動で巡回します (V)",
  cinemaFront: "前線: {0} 対 {1}",
  cinemaFrontAdvance: "前線: {0}が{1}を押している",
  cinemaFrontHolds: "前線: {1}が{0}の攻勢をしのいでいる",
  cinemaCapital: "{0}の首都が脅かされている",
  cinemaGiant: "最大の国 {0}",
  cinemaSpotlight: "注目の国: {0}",
  cinemaOverview: "世界全体",
  timelineButton: "年表",
  timelineTitle: "世界の歴史: 国々の興亡を再生します (T)",
  timelineHeading: "世界の歴史",
  timelineClose: "閉じる",
  timelinePlay: "再生",
  timelinePause: "一時停止",
  timelineLive: "最新",
  timelineSave: "画像を保存",
  timelineSpeed: "再生速度",
  timelineEras: "各時代の幕開けの世界",
  timelineEmpty: "歴史を記録中です。しばらくお待ちください。",
  timelinePowers: "この時代の大国",
  timelineMilestones: "転換点",
  timelineNoMilestones: "まだ転換点はありません。",
  timelineNations: "{0}か国",
  timelineFrame: "{0} · {1}か国",
};
