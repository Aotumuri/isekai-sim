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
  },
} as const;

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
