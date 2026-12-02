// Provides English and Japanese UI labels for the observation panels.

/** Supported UI languages. */
export type UiLanguage = "en" | "ja";

const MESSAGES = {
  en: {
    chronicleTitle: "World Chronicle",
    autoFollow: " Auto-follow headlines",
    autoPace: " Auto-pace (slow for news, speed through quiet)",
    selectedOnly: " Selected nation only",
    copyHistory: "Copy history",
    copied: "Copied!",
    copyFailed: "Copy failed",
    rankingTitle: "Largest Nations",
    warsTitle: "Ongoing Wars",
    warsEmpty: "At peace for now.",
    daysSuffix: " days",
    rankingHint: "Share of all land. Click a row to select the nation.",
    chronicleEmpty: "No news yet. Headlines appear here as history unfolds.",
    chronicleHint: "Click the title to fold or unfold.",
  },
  ja: {
    chronicleTitle: "世界年代記",
    autoFollow: " 見出しを自動追従",
    autoPace: " 自動ペース調整（見出しで減速、静かなら加速）",
    selectedOnly: " 選択中の国のみ",
    copyHistory: "年表をコピー",
    copied: "コピーしました",
    copyFailed: "コピーに失敗しました",
    rankingTitle: "最大国ランキング",
    warsTitle: "進行中の戦争",
    warsEmpty: "今のところ平和です。",
    daysSuffix: "日",
    rankingHint: "全陸地に占める割合。行をクリックでその国を選択。",
    chronicleEmpty: "まだ出来事はありません。歴史が動くとここに見出しが出ます。",
    chronicleHint: "タイトルをクリックで折りたたみ・展開。",
  },
} as const;

const HEADLINES: Record<UiLanguage, Partial<Record<string, string>>> = {
  en: {},
  ja: {
    "war-declared": "{0}が{1}に宣戦した。",
    "war-ended": "{0}と{1}の戦争が終結した。",
    "nation-fell": "{0}が地図から消えた。",
    "nation-risen": "新国家{0}が誕生した。",
    "capital-fell": "{0}の首都が陥落した。",
    "new-leader": "{0}が最大国になった。",
    "alliance-formed": "{0}と{1}が同盟を結んだ。",
    "alliance-ended": "{0}と{1}の同盟が終わった。",
    revolution: "{0}で革命が起き、{1}が独立を宣言した。",
    ultimatum: "{0}が{1}に最後通牒を突きつけた。",
    puppet: "{0}が{1}に傀儡政権を樹立した。",
    "peace-signed": "{0}と{1}が講和した。",
    unrest: "{0}で国内の不満が高まっている。",
    "exile-began": "{0}の政府が亡命した。",
    "exile-ended": "{0}の亡命政府が消滅した。",
  },
};

/**
 * Renders a headline in the UI language, falling back to the original English text.
 *
 * @param language The UI language.
 * @param kind The headline kind.
 * @param names Display names substituted for {0}, {1}.
 * @param fallback Text used when no template exists or no names were recorded.
 * @returns The localized headline.
 */
export function translateHeadline(language: UiLanguage, kind: string, names: readonly string[], fallback: string): string {
  const template = HEADLINES[language][kind];
  if (!template || names.length === 0) return fallback;
  return template.replace(/\{(\d)\}/g, (_, index: string) => names[Number(index)] ?? "");
}

/** Message keys shared by every language. */
export type MessageKey = keyof (typeof MESSAGES)["en"];

/**
 * Picks the UI language from a browser language tag.
 *
 * @param tag Value such as navigator.language.
 * @returns "ja" for Japanese tags and "en" otherwise.
 */
export function detectUiLanguage(tag: string | undefined): UiLanguage {
  return tag?.toLowerCase().startsWith("ja") ? "ja" : "en";
}

/**
 * Looks up a label in a language.
 *
 * @param language The UI language.
 * @param key The message key.
 * @returns The localized label.
 */
export function translateMessage(language: UiLanguage, key: MessageKey): string {
  return MESSAGES[language][key];
}
