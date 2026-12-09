// Provides English and Japanese UI labels for the observation panels.
import { EN_MESSAGES, type MessageKey } from "./locales/en";
import { JA_MESSAGES } from "./locales/ja";
import { formatWorldDate, fastTicksToDays, DAYS_PER_YEAR } from "../sim/time";
import { WAR_CAUSE_PHRASES } from "../sim/chronicle";
import { FRONTIER_HEADLINES_JA } from "./frontier-headlines-ja";
import { FAITH_HEADLINES_JA, localizeFaithNames } from "./faith-headlines-ja";

/** Supported UI languages. */
export type UiLanguage = "en" | "ja";

const MESSAGES: Record<UiLanguage, Record<MessageKey, string>> = { en: EN_MESSAGES, ja: JA_MESSAGES };

const HEADLINES: Record<UiLanguage, Partial<Record<string, string>>> = {
  en: {},
  ja: {
    ...FRONTIER_HEADLINES_JA,
    ...FAITH_HEADLINES_JA,
    "war-declared": "{0}が{1}に宣戦した。",
    "war-declared:3": "{0}が{1}に宣戦した（{2}）。",
    "war-ended": "{0}と{1}の戦争が終結した。",
    "war-ended:4": "{0}と{1}の戦争が終結した。{2}が{3}州の領土を得た。",
    "nation-fell": "{0}が地図から消えた。",
    epitaph: "{0}の墓碑銘：存続{1}年、最大{2}州、君主{3}人、最後の君主は{4}。",
    "meteoric-rise": "急成長：{0}が10年で領土を倍増させた（{1}州から{2}州）。",
    "great-decline": "大衰退：{0}が10年で領土の半分を失った（{1}州から{2}州）。",
    "nation-anniversary": "記念日：{0}は建国から{1}年を迎えた。",
    "world-population": "世界の人口が初期より{0}%増えた。",
    "war-remembered": "{3}の{4}戦争（{0}対{1}）は{2}年続いて終わった。",
    decade: "{0}年の十年回顧：戦争{1}件、首都陥落{2}件、消えた国{3}か国、興った国{4}か国、現在の最大国は{5}。",
    century: "{0}年の世紀回顧：戦争{1}件、首都陥落{2}件、消えた国{3}か国、興った国{4}か国、現在の最大国は{5}。",
    "nation-fell:2": "{0}が建国から{1}年で地図から消えた。",
    "nation-risen": "新国家{0}が誕生した。",
    "capital-fell": "{0}の首都が陥落した。",
    "new-leader": "{0}が最大国になった。",
    "alliance-formed": "{0}と{1}が同盟を結んだ。",
    "alliance-ended": "{0}と{1}の同盟が終わった。",
    revolution: "{0}で革命が起き、{1}が独立を宣言した。",
    ultimatum: "{0}が{1}に最後通牒を突きつけた。",
    puppet: "{0}が{1}に傀儡政権を樹立した。",
    "peace-signed": "{0}と{1}が講和した。",
    "year-summary": "{0}年が終わった。国は{1}か国、戦争は{2}件、最大国は{3}（{4}%）。",
    unrest: "{0}で国内の不満が高まっている。",
    "exile-began": "{0}の政府が亡命した。",
    "exile-ended": "{0}の亡命政府が消滅した。",
    "era-began": "{0}の時代が始まった。",
    rivalry: "{0}と{1}は宿敵となった。両国の戦争はこれで{2}度目だ。",
    "research-pact": "{0}と{1}が研究協定を結んだ。",
    guarantee: "{0}と{1}が互いの独立を守ると誓った。",
    "royal-marriage": "{0}と{1}の王家が婚姻で結ばれた。",
    "research-milestone": "{0}の研究が合計レベル{1}に達した。",
    drought: "{0}を干ばつが襲い、今年の収穫は大きく落ち込む。",
    breakthrough: "{0}の科学者が飛躍的な発見をした。",
    "bloc-war": "{0}陣営（{2}か国）と{1}陣営（{3}か国）が全面戦争に突入した。",
    "world-war": "世界大戦が勃発した。{0}か国が戦争状態にある。",
    "world-war-ended": "{0}年にわたる世界大戦が終結した。最大で{1}か国が戦争状態にあった。",
    hegemon: "{0}が覇権国に成長した。周辺の国々は警戒を強めている。",
    "gold-rush": "{0}でゴールドラッシュが起き、国庫が潤った。",
    "wonder-begun": "{0}が{1}の建設に着手した。",
    "disaster-relief": "{0}は災害に見舞われた{1}に救援金を送った。",
    comet: "{0}年、彗星が空を横切り、どの国も不安に包まれた。",
    "ruler-died": "{0}の{4}{1}（{2}）が{3}年の在任を終えて世を去った。",
    "cold-war": "冷戦が始まった。{0}と{1}は深く敵視し合っている。",
    "cold-war-ended": "{0}と{1}の冷戦は雪解けを迎えた。",
    mediation: "{0}が{1}と{2}の和平交渉を仲介した。",
    "personal-union": "{1}の王位が{0}の王家に渡り、両国は同君連合となった。",
    "ruler-friendship": "{1}の{0}と{3}の{2}は、親密な友情を結んだ。",
    "ruler-feud": "{1}の{0}と{3}の{2}は、深い確執に陥った。",
    "envoy-apology": "{0}が{1}の宮廷での使節の失態を謝罪した。",
    "envoy-scandal": "{0}の使節が{1}の宮廷から追放された。",
    "pretender-sheltered": "{0}の王位を狙う僭称者が{1}の宮廷に身を寄せた。",
    "pretender-war": "{0}が僭称者を{1}の王座に就けるため出兵した。",
    "pretender-crowned": "僭称者が{1}の後ろ盾を得て{0}の王座に就いた。",
    "pretender-faded": "{0}の王位を狙った僭称者の野望は潰えた。",
    "secret-pact-honoured": "{0}が{1}との密約を守って参戦した。",
    "secret-pact-leaked": "{0}と{1}が{2}を標的にした密約が露見した。",
    coalition: "{0}の圧倒的な力に対抗して、諸国が結束した。",
    "ruler-mishap": "{0}の君主が不慮の事故で世を去った。",
    "hostage-exchange": "{0}と{1}は和平の証として貴族の人質を交換した。",
    "coup-civil-war": "{0}でクーデター未遂が軍を二分し、{1}が分離して内戦が始まった。",
    coup: "{0}で将軍がクーデターを起こして政権を奪った。",
    jubilee: "{0}の君主が在位20年の祝祭を催した。",
    coronation: "{0}の使節が{1}の戴冠式に列席した。",
    "world-games": "{0}が{1}で開かれた世界競技会を制した。",
    "world-congress": "{0}会議が{2}大国の間で{1}に終わった。",
    "regime-republic": "{0}で王政が倒れ、共和制が宣言された。",
    "regime-crown": "{0}で強権者が王冠を奪い、共和制は終わった。",
    "governorate-founded": "{0}は併合した{3}地区を総督{1}のもと、{2}総督府として統治することにした。",
    "governorate-revolt": "{0}の{1}総督府で、総督{2}に対する反乱が起きた。",
    "governorate-self-rule": "{0}は{1}総督府に広い自治を認めた。",
    "governorate-crackdown": "{0}は秩序回復のため、総督{1}を{2}総督府に送り込んだ。",
    "governorate-integrated": "{1}総督府は{0}の通常の州に統合された。",
    "governorate-independence": "{0}の{1}総督府が{2}として独立した。",
    "federation-formed": "{1}か国が連邦を結成した。{0}が誕生した。",
    "federation-secession": "{0}が{1}から離脱した。",
    "federation-dissolved": "{0}は構成国が足りなくなり解消された。",
    "doctrine-shift": "新しい君主のもと、{0}は{1}の道へ舵を切った。",
    "ruler-slain": "{0}の首都陥落で、{2}{1}が討ち死にした。",
    succession: "{0}で{1}が{2}に就任した。",
    "empire-fragmented": "{0}帝国が分裂し、{1}が離脱した。",
    "ruler-assassinated": "{0}で{2}{1}が暗殺された。",
    "assassination-blamed": "{0}は君主暗殺の黒幕として{1}を非難した。",
    "famine-relief": "{0}は飢饉に苦しむ{1}へ穀物を送った。",
    "federal-bailout": "{0}が連邦の資金で不穏な{1}を支えた。",
    "federal-presidency": "{0}が{1}の議長国を引き継いだ。",
    "federal-act": "{0}の連邦議会が「{1}」を{2}対{3}で可決した。",
    "federal-reform": "{0}は{1}となった。",
    "federal-mobilization": "{1}が{0}の戦費を連邦基金から支出した。",
    "federal-unification": "{0}が{1}を併合し、連邦は単一の国家となった。",
    "league-founded": "{1}か国の交易国が関税なしの同盟を結び、{0}が誕生した。",
    "national-unification": "{0}と{1}が一つの民族国家として統一された。",
    "trade-war": "{0}が{1}を相手に貿易戦争で優位に立った。",
    "league-dissolved": "{0}は結びつきを失って解消された。",
    "order-founded": "{0}が{1}の宗教騎士団を創設した。",
    "order-disbanded": "{0}の{1}騎士団は解散した。",
    "order-rides": "{1}騎士団が{0}のために戦場へ向かった。",
    "tribute-established": "{0}は{1}の朝貢国となり、保護と引き換えに貢納を始めた。",
    "tribute-ended": "{0}は{1}への朝貢を拒んだ。",
    "federal-accession": "{0}が{1}に加盟した。",
    "abdication": "{0}の{1}が国内の不満を受けて退位した。",
    "recognition": "{0}は{2}に対抗し、離脱した{1}を国家として承認した。",
    "regency": "{0}では幼い君主{1}が即位し、摂政{2}が政務を執ることになった。",
    "came-of-age": "{0}の{1}が成人し、摂政{2}から政務を引き継いだ。",
    "succession-dispute": "{0}で{1}が争いの末に権力を握り、国内に不満が広がっている。",
    "wonder-lost": "{0}の首都陥落で{1}の建設が中止された。",
    "wonder-built": "{0}が{1}を完成させた。",
    eruption: "{0}で火山が噴火し、降り注いだ灰が来年の収穫に影を落とす。",
    "golden-age": "{0}に黄金時代が訪れ、芸術と学問が花開いた。",
    "locust-swarm": "{0}をイナゴの大群が襲い、穀物の備蓄が食い荒らされた。",
    earthquake: "{0}を大地震が襲い、多くの命と復興費用が失われた。",
    spoils: "{0}が講和の条件として{1}から領土を獲得した。",
    epidemic: "{0}で疫病が広がり、人口が減った。",
    "bumper-harvest": "{0}は豊作に恵まれた。",
    "tech-leader": "{0}が研究で世界の先頭に立った。",
    "tech-edge": "{0}は優れた技術で{1}に対し優位に立った。",
    "tech-era": "世界は技術の「{0}」時代に入った。",
    espionage: "{0}の密偵が{1}の設計を盗み出した。",
    "commander-cautious": "{0}の慎重な指揮官は、軍を温存するため攻勢を打ち切った。",
    "commander-bold": "{0}の果敢な指揮官は、軍が尽きるまで攻勢を続けた。",
    "research-first": "{0}が世界で初めて{1}の研究をレベル{2}に到達させた。",
    "price-surge": "{0}の価格が通常の{1}倍に高騰した。",
    "price-crash": "{0}の価格が通常の{1}倍に暴落した。",
    "hub-rose": "{0}の{1}が一大交易拠点として台頭した。",
    "hub-faded": "{0}の{1}は交易が途絶え、もはや交易拠点ではなくなった。",
    "hub-captured": "{0}が{2}の交易拠点を{1}から奪った。",
    "toll-hike": "{0}が{1}の通行料を{2}%に引き上げ、外国商人から不満が上がっている。",
    "blockade-began": "{0}の艦隊が{1}の交易拠点{2}を封鎖した。",
    "blockade-lifted": "{2}の封鎖が解かれた。",
    "trade-embargo": "{0}は通行料と封鎖をめぐり{1}への禁輸に踏み切った。",
    "economic-boom": "{0}は好景気に沸いている。",
    depression: "{0}は不況に陥った。",
    "world-depression": "第{0}年、貿易が崩壊し、世界は大不況に陥った。",
    "world-boom": "第{0}年、世界的な好景気がすべての交易国を潤している。",
    "guild-founded": "{0}の{1}の商人たちがギルドを結成した。",
    "guild-moved": "商人ギルドが{0}の{1}へ拠点を移した。",
    "guild-dissolved": "{1}の商人ギルドは拠点を失い解散した。",
    "guild-loan": "{1}の商人ギルドが{0}の戦費として{2}を貸し付けた。",
    "guild-default": "{0}は{1}の商人ギルドへの借金を踏み倒した。",
    "guild-lobby": "{1}の商人ギルドが{0}で税率{2}%への減税を勝ち取った。",
    "mercenary-founded": "解散した兵士たちから、傭兵団{0}が結成された。",
    "mercenary-hired": "{0}は{1}との戦いのため傭兵団{2}を雇った。",
    "mercenary-defected": "{1}に報酬を払われなかった傭兵団{2}は、{0}に寝返った。",
    "mercenary-bandits": "職を失った傭兵団{1}は野盗と化し、{0}の地を荒らし回った。",
    "mercenary-plunder": "報酬を得られなかった傭兵団{1}は{0}の地を略奪して去った。",
    "mercenary-destroyed": "傭兵団{1}は{0}のために戦い、壊滅した。",
    "customs-union": "{0}と{1}は関税同盟を結び、通行料なしで交易するようになった。",
    "customs-union-ended": "{0}と{1}の関税同盟は崩壊した。",
    "state-bankruptcy": "{0}は国家破綻し、給与を受けられない兵が脱走して不満が広がった。",
    "war-loan": "{0}は戦争を続ける{1}に{2}を貸し付けた。",
    "loan-default": "{0}は{1}からの借金を踏み倒した。",
    "trade-fair": "{0}の{1}で大交易市が開かれた。",
    "shipment-raided": "賊が{0}から{1}へ向かう{2}の積み荷を奪った。",
  },
};

const RESEARCH_BRANCH_MESSAGE_KEYS: Readonly<Record<string, MessageKey>> = {
  firepower: "brFirepower", reliability: "brReliability", materials: "brMaterials", fuel: "brFuel", logistics: "brLogistics",
  production: "brProduction", armor: "brArmor", mobility: "brMobility", handling: "brHandling", capacity: "brCapacity",
};

const RESOURCE_NAMES_JA: Readonly<Record<string, string>> = { steel: "鉄鋼", fuel: "燃料", weapons: "兵器", copper: "銅", rubber: "ゴム", tungsten: "タングステン", food: "食料" };

const WONDER_NAMES_JA: Readonly<Record<string, string>> = { "great-library": "大図書館", "grand-canal": "大運河", "sky-temple": "天空の神殿", colossus: "巨像", "great-wall": "万里の長城", "royal-observatory": "王立天文台" };

const RULER_EPITHETS_JA: Readonly<Record<string, string>> = { unlucky: "不運王", conqueror: "征服王", hapless: "失地王", builder: "建設王", wise: "賢王", steady: "堅実王" };

const FEDERAL_ACTS_JA: Readonly<Record<string, string>> = { centralise: "権限の中央集約", devolve: "構成国への権限委譲", invest: "連邦基金の全構成国への投資", customs: "関税同盟の創設", court: "連邦裁判所の創設" };
const DOCTRINE_NAMES_JA: Readonly<Record<string, string>> = { expansionist: "拡張主義", merchant: "商業重視", technocrat: "技術官僚", guardian: "守護", pragmatist: "現実主義", isolationist: "孤立主義" };

const HEAD_TITLES_JA: Readonly<Record<string, string>> = { kingdom: "国王", empire: "皇帝", republic: "大統領", theocracy: "教主", federation: "連邦首相" };

const CONGRESS_OUTCOMES_JA: Readonly<Record<string, string>> = { concord: "協調", compromise: "妥協", deadlock: "決裂" };

const TECH_ERA_NAMES_JA: Readonly<Record<string, string>> = { dawn: "夜明け", early: "黎明", industrial: "工業", mechanized: "機械化", modern: "近代" };

const WAR_CAUSES: Record<UiLanguage, Partial<Record<string, string>>> = {
  en: {},
  ja: {
    "diplomatic-crisis": "外交危機の末",
    "defensive-alliance": "防衛同盟の履行として",
    "faction-obligation": "派閥の義務として",
    "allied-request": "同盟国の要請で",
    "subject-uprising": "属国の蜂起として",
    revanche: "失地を取り戻すため",
    succession: "王位継承権を主張して",
    "colonial-independence": "植民地の独立戦争として",
    "trade-dispute": "通行料と封鎖をめぐって",
    "holy-war": "聖戦として",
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
  if (language === "ja") names = localizeFaithNames(kind, names);
  const template = HEADLINES[language][`${kind}:${names.length}`] ?? HEADLINES[language][kind];
  if (!template || names.length === 0) return fallback;
  // The third name of a war headline is a cause key with its own localized phrase.
  if (kind === "tech-era" && names.length === 1) return template.replace("{0}", TECH_ERA_NAMES_JA[names[0]!] ?? names[0]!);
  if ((kind === "wonder-begun" || kind === "wonder-built" || kind === "wonder-lost") && names.length === 2) return template.replace("{0}", names[0]!).replace("{1}", WONDER_NAMES_JA[names[1]!] ?? names[1]!);
  if (kind === "ruler-died" && names.length >= 4) return template.replace("{0}", names[0]!).replace("{1}", names[1]!).replace("{2}", RULER_EPITHETS_JA[names[2]!] ?? names[2]!).replace("{3}", names[3]!).replace("{4}", HEAD_TITLES_JA[names[4] ?? ""] ?? "君主");
  if ((kind === "ruler-slain" || kind === "ruler-assassinated" || kind === "succession") && names.length >= 2) return template.replace("{0}", names[0]!).replace("{1}", names[1]!).replace("{2}", HEAD_TITLES_JA[names[2] ?? ""] ?? "君主");
  if (kind === "world-congress" && names.length === 3) return template.replace("{0}", names[0]!).replace("{1}", CONGRESS_OUTCOMES_JA[names[1]!] ?? names[1]!).replace("{2}", names[2]!);
  if (kind === "shipment-raided" && names.length === 3) return template.replace("{0}", names[0]!).replace("{1}", names[1]!).replace("{2}", RESOURCE_NAMES_JA[names[2]!] ?? names[2]!);
  if ((kind === "price-surge" || kind === "price-crash") && names.length === 2) return template.replace("{0}", RESOURCE_NAMES_JA[names[0]!] ?? names[0]!).replace("{1}", names[1]!);
  if (kind === "war-remembered" && names.length === 5) return template.replace("{0}", names[0]!).replace("{1}", names[1]!).replace("{2}", names[2]!).replace("{3}", WAR_ADJECTIVES_JA[names[3]!] ?? names[3]!).replace("{4}", WAR_NOUNS_JA[names[4]!] ?? names[4]!);
  if (kind === "federal-act" && names.length === 4) return template.replace("{0}", names[0]!).replace("{1}", FEDERAL_ACTS_JA[names[1]!] ?? names[1]!).replace("{2}", names[2]!).replace("{3}", names[3]!);
  if (kind === "federal-reform" && names.length === 2) return template.replace("{0}", names[0]!).replace("{1}", names[1] === "confederation" ? "国家連合" : "連邦");
  if (kind === "doctrine-shift" && names.length === 2) return template.replace("{0}", names[0]!).replace("{1}", DOCTRINE_NAMES_JA[names[1]!] ?? names[1]!);
  if (kind === "research-first" && names.length === 3) {
    const branch = RESEARCH_BRANCH_MESSAGE_KEYS[names[1]!];
    return template.replace(/\{(\d)\}/g, (_, index: string) => (index === "1" && branch ? MESSAGES[language][branch] : names[Number(index)] ?? ""));
  }
  const words = kind === "war-declared" && names.length === 3 ? [names[0]!, names[1]!, WAR_CAUSES[language][names[2]!] ?? names[2]!] : names;
  return template.replace(/\{(\d)\}/g, (_, index: string) => words[Number(index)] ?? "");
}

/**
 * Localized phrase for a war cause, or undefined when the cause has no phrase.
 *
 * @param language UI language.
 * @param cause Recorded war cause key.
 */
export function translateWarCause(language: UiLanguage, cause: string): string | undefined {
  return language === "ja" ? WAR_CAUSES.ja[cause] : WAR_CAUSE_PHRASES[cause as keyof typeof WAR_CAUSE_PHRASES];
}

export type { MessageKey };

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

/**
 * Formats a world date in the UI language.
 *
 * @param language The UI language.
 * @param fastTick Fast tick to format.
 * @returns "Year 3, day 12" in English or "第3年 12日目" in Japanese.
 */
export function formatLocalizedDate(language: UiLanguage, fastTick: number): string {
  if (language === "en" || !Number.isSafeInteger(fastTick) || fastTick < 0) return formatWorldDate(fastTick);
  const days = fastTicksToDays(fastTick);
  return `第${Math.floor(days / DAYS_PER_YEAR) + 1}年 ${days % DAYS_PER_YEAR + 1}日目`;
}

const WAR_ADJECTIVES_JA: Readonly<Record<string, string>> = { Long: "長き", Grey: "灰色", Bitter: "苦き", Iron: "鉄", Pale: "蒼ざめた", Silent: "沈黙", Crimson: "紅", Weary: "疲弊" };
const WAR_NOUNS_JA: Readonly<Record<string, string>> = { Succession: "継承", Crown: "王冠", Toll: "関税", Harbor: "港", Faith: "信仰", Altar: "祭壇", Revenge: "復讐", Reckoning: "清算", Border: "国境", Frontier: "辺境", River: "河", Plains: "平原" };

const HUD_KEY_LINES: Record<UiLanguage, readonly string[]> = {
  en: ["Keys [ ] or 1-8", "Hold Space: Region / naval orders", "E: Diplomacy · C: Claims · F: Debug", "D: Debug settings · P: Pause", "V: Cinema camera (N: next shot) · T: Timeline · H: Hide panels", "God mode open: Alt+1-9 arm a map tool · Esc disarm"],
  ja: ["キー [ ] または 1-8: 速度", "Space長押し: 地域・海軍の指示", "E: 外交 · C: 領有権 · F: デバッグ", "D: デバッグ設定 · P: 一時停止", "V: シネマカメラ（N: 次のカット） · T: 年表 · H: パネルを隠す", "神モード中: Alt+1-9 でマップツール · Esc で解除"],
};

/**
 * Lists the keyboard hint lines shown in the time HUD.
 *
 * @param language The UI language.
 * @returns One hint per line.
 */
export function getHudKeyLines(language: UiLanguage): readonly string[] {
  return HUD_KEY_LINES[language];
}

/**
 * Exposes the translation tables so tests can verify that every language is complete.
 *
 * @returns Message tables, headline templates and HUD hint lines, each keyed by language.
 */
export function getTranslationCatalog(): {
  messages: Record<UiLanguage, Readonly<Record<string, string>>>;
  headlines: Record<UiLanguage, Readonly<Partial<Record<string, string>>>>;
  hudKeyLines: Record<UiLanguage, readonly string[]>;
} {
  return { messages: MESSAGES, headlines: HEADLINES, hudKeyLines: HUD_KEY_LINES };
}

let currentLanguage: UiLanguage = detectUiLanguage(typeof navigator === "undefined" ? undefined : navigator.language);

/**
 * Overrides the language used by tr, mainly for tests.
 *
 * @param language The language to use from now on.
 */
export function setUiLanguage(language: UiLanguage): void {
  currentLanguage = language;
}

/**
 * Returns the language tr currently uses.
 *
 * @returns The active UI language.
 */
export function getUiLanguage(): UiLanguage {
  return currentLanguage;
}

/**
 * Translates a message key in the active language, substituting {0}, {1}, ... with args.
 *
 * @param key The message key.
 * @param args Values for the numbered placeholders.
 * @returns The localized text.
 */
export function tr(key: MessageKey, ...args: readonly (string | number)[]): string {
  return MESSAGES[currentLanguage][key].replace(/\{(\d+)\}/g, (_, index: string) => String(args[Number(index)] ?? ""));
}
