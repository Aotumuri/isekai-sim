// Japanese templates for the faith, culture and great-person chronicle headlines.

/** Japanese headline templates keyed by chronicle kind; religion and culture names stay in the Latin alphabet. */
export const FAITH_HEADLINES_JA: Readonly<Record<string, string>> = {
  "faith-founded": "{0}で預言者{1}が{2}の教えを説き始めた。",
  "faith-schism": "{0}の{1}が{2}から袂を分かち、{3}を興した。",
  "faith-faded": "{0}は最後の信徒の地区を失い、歴史から消えた。",
  "holy-city-taken": "{0}が{1}から{2}の聖地を奪った。",
  "holy-war": "{0}が{2}の名のもとに{1}へ聖戦を宣言した。",
  "holy-war-ended": "{0}と{1}の聖戦が終わった。{0}は{3}の{2}地区に{4}を強いた。",
  "culture-leads": "{0}文化が最も多くの地区を占める文化になった（{2}地区中{1}地区）。",
  "culture-sphere": "{0}文化圏が{1}か国に広がった。",
  "culture-shift": "{0}の人々は{1}の暮らしを営むようになった。",
  "great-person": "{0}に{2}{1}が現れ、名声を得た。",
  "great-person-died": "{0}の{2}{1}が{3}年の名声ののちに世を去った。",
};

const GREAT_PERSON_KINDS_JA: Readonly<Record<string, string>> = { scholar: "学者", artist: "芸術家", general: "将軍", prophet: "預言者" };

/**
 * Replaces the calling key of a great-person headline with its Japanese word.
 *
 * @param kind Chronicle kind.
 * @param names Recorded names.
 * @returns The names with the calling localized; other kinds are returned unchanged.
 */
export function localizeFaithNames(kind: string, names: readonly string[]): readonly string[] {
  if ((kind !== "great-person" && kind !== "great-person-died") || names.length < 3) return names;
  const localized = [...names];
  localized[2] = GREAT_PERSON_KINDS_JA[names[2]!] ?? names[2]!;
  return localized;
}
