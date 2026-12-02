// Japanese UI messages of the commerce panel.
import type { COMMERCE_EN_MESSAGES } from "./commerce-en";

/** Japanese commerce message table. */
export const COMMERCE_JA_MESSAGES: Record<keyof typeof COMMERCE_EN_MESSAGES, string> = {
  commerceTitle: "市場と商業",
  commerceHint: "平常時を1とした価格。交易拠点をクリックすると所有国を選択します。",
  commerceHubs: "交易拠点",
  commerceHubsEmpty: "まだ交易拠点はありません。",
  commerceHubLine: "{0} · {1} · 通行料{2}%",
  commerceBlockaded: " · 封鎖中",
  commerceGuilds: "ギルド",
  commerceGuildLine: "{0}ギルド: 資産{1}、影響力{2}",
  commerceCompanies: "傭兵団",
  commerceCompanyLine: "傭兵団{0}（戦力{1}）· {2}",
  commerceCompanyFree: "雇い主募集中",
  commerceTotals: "関税同盟{0} · 国家間の借金{1} · 略奪された積み荷{2}",
  commerceEconomy: "景気",
  commerceEconomyLine: "好景気{0} · 不況{1} · 恐慌{2}",
};
