// Translates simulation event messages (generated in English) into Japanese for display.
import { getBranchName, getFamilyName, getResourceName, getTreatyName } from "./ui-names";
import { getUiLanguage, type UiLanguage } from "./i18n";
import { SIM_TEXT_JA } from "./sim-text-ja";

/** One translation rule for a family of English event messages. */
interface EventRule {
  /** Example English message the pattern must match, used by tests. */
  sample: string;
  /** Anchored pattern over the English message; capture groups become $1, $2, ... */
  pattern: RegExp;
  /** Japanese template; $n inserts capture group n. */
  ja: string;
  /** Optional per-group mappers that localize a captured identifier. */
  map?: Record<number, (value: string) => string>;
}

const treaty = (value: string) => getTreatyName(value);
const resource = (value: string) => getResourceName(value);
const family = (value: string) => getFamilyName(value);
const side = (value: string) => (value === "defensive" ? "防衛" : "攻勢");
const status = (value: string) => ({ accepted: "受諾", declined: "拒否", rejected: "拒否", withdrawn: "撤回", expired: "失効" })[value] ?? value;

/** Rules tried in order; the first match wins, so specific patterns come before generic ones. */
export const EVENT_RULES: readonly EventRule[] = [
  { sample: "Divine war in A: the gods whisper of vengeance and A marches on B.", pattern: /^Divine war in (.+?): the gods whisper of vengeance and (.+?) marches on (.+?)\.$/, ja: "$1に神の囁きが復讐を促し、$2が$3へ進軍した。" },
  { sample: "Divine peace treaty in A: the gods end every war the nation fights.", pattern: /^Divine peace treaty in (.+?): the gods end every war the nation fights\.$/, ja: "$1の戦争を神がすべて終わらせた。" },
  { sample: "Settlers arrive in A: people of B fill a district.", pattern: /^Settlers arrive in (.+?): people of (.+?) fill a district\.$/, ja: "$1の一地区に$2の民が入植した。" },
  { sample: "Land sunk in A: a district vanishes beneath the waves.", pattern: /^Land sunk in (.+?): a district vanishes beneath the waves\.$/, ja: "$1の一地区が波の下に沈んだ。" },
  { sample: "Volcano in A: a mountain erupts over a district and 25% of its people are buried.", pattern: /^Volcano in (.+?): a mountain erupts over a district and (\d+)% of its people are buried\.$/, ja: "$1の一地区で火山が噴火し、住民の$2%が埋もれた。" },
  { sample: "City founded in A: a new city rises in a district.", pattern: /^City founded in (.+?): a new city rises in a district\.$/, ja: "$1の一地区に新しい都市が興った。" },
  { sample: "Alliance decreed: A and B are bound together.", pattern: /^Alliance decreed: (.+?) and (.+?) are bound together\.$/, ja: "$1と$2が同盟で結ばれた。" },
  { sample: "Marriage decreed: the houses of A and B are wed.", pattern: /^Marriage decreed: the houses of (.+?) and (.+?) are wed\.$/, ja: "$1と$2の王家が婚姻で結ばれた。" },
  { sample: "Painted drought in A: the sun scorches a district for a year.", pattern: /^Painted drought in (.+?): the sun scorches a district for a year\.$/, ja: "$1の一地区を日照りが1年間襲う。" },
  { sample: "Painted rain in A: gentle rains soak a district for a year.", pattern: /^Painted rain in (.+?): gentle rains soak a district for a year\.$/, ja: "$1の一地区に恵みの雨が1年間降り続く。" },
  { sample: "Painted blizzard in A: snow buries a district for a year.", pattern: /^Painted blizzard in (.+?): snow buries a district for a year\.$/, ja: "$1の一地区が吹雪に1年間埋もれる。" },
  { sample: "Arms race begins: A and B arm against each other.", pattern: /^Arms race begins: (.+?) and (.+?) arm against each other\.$/, ja: "$1と$2が互いに軍備を拡張し始めた（軍拡競争）。" },
  { sample: "Arms race ended: A and B stand down after 6 years.", pattern: /^Arms race ended: (.+?) and (.+?) stand down after (\d+) years\.$/, ja: "$1と$2は$3年続いた軍拡競争を終えた。" },
  { sample: "Asylum: A shelters about 40 refugees fleeing B, which resents it.", pattern: /^Asylum: (.+?) shelters about (\d+) refugees fleeing (.+?), which resents it\.$/, ja: "$1が$3から逃れた約$2人の難民を受け入れた。$3はこれを快く思っていない。" },
  { sample: "Battle of Korvel: A and B lose 1500 soldiers in a single clash.", pattern: /^Battle of (.+?): (.+?) and (.+?) lose (\d+) soldiers in a single clash\.$/, ja: "$1の戦い：$2と$3は一度の衝突で$4人の兵を失った。" },
  { sample: "Hunger raids: starving A plunders the granaries of B.", pattern: /^Hunger raids: starving (.+?) plunders the granaries of (.+?)\.$/, ja: "飢えた$1が$2の穀倉を襲った。" },
  { sample: "Plague spreads: the sickness of A crosses the border into B.", pattern: /^Plague spreads: the sickness of (.+?) crosses the border into (.+?)\.$/, ja: "$1の疫病が国境を越えて$2に広がった。" },
  { sample: "Treaty of Korvel: A celebrates victory over B, whose people hunt for traitors.", pattern: /^Treaty of (.+?): (.+?) celebrates victory over (.+?), whose people hunt for traitors\.$/, ja: "$1条約：$2が$3への勝利を祝う一方、$3では裏切り者探しが始まった。" },
  { sample: "Long reign ends in A: after 35 years on the throne, the realm is uneasy without its ruler.", pattern: /^Long reign ends in (.+?): after (\d+) years on the throne, the realm is uneasy without its ruler\.$/, ja: "$1の$2年に及ぶ治世が終わり、国中が君主なき不安に包まれた。" },
  { sample: "General's ambition in A: after 3 famous victories the army's favourite eyes the throne.", pattern: /^General's ambition in (.+?): after (\d+) famous victories the army's favourite eyes the throne\.$/, ja: "$1：$2度の名高い勝利を重ねた軍の寵児が、玉座をうかがい始めた。" },
  { sample: "Winter campaign: the cold kills 500 soldiers of A camped on foreign soil.", pattern: /^Winter campaign: the cold kills (\d+) soldiers of (.+?) camped on foreign soil\.$/, ja: "冬の遠征：異国の地に陣を張る$2の兵$1人が寒さで命を落とした。" },
  { sample: "Coin debased in A: an empty treasury clips the coinage to pay for the war.", pattern: /^Coin debased in (.+?): an empty treasury clips the coinage to pay for the war\.$/, ja: "$1：空の国庫が戦費のために貨幣の質を落とした。" },
  { sample: "Great fire in A: flames sweep the capital and its people rebuild from the ashes.", pattern: /^Great fire in (.+?): flames sweep the capital and its people rebuild from the ashes\.$/, ja: "$1の首都を大火が襲い、人々は灰の中から再建に取りかかった。" },
  { sample: "Long peace: 5 years without war fill the treasuries of the world.", pattern: /^Long peace: (\d+) years without war fill the treasuries of the world\.$/, ja: "長い平和：$1年間戦争のない世界で、各国の国庫が満ちた。" },
  { sample: "Border fair: merchants of A and B feast together and old grievances ease.", pattern: /^Border fair: merchants of (.+?) and (.+?) feast together and old grievances ease\.$/, ja: "国境の市：$1と$2の商人が共に宴を開き、積年の遺恨が和らいだ。" },
  { sample: "Bread riots in A: after 2 hungry years the capital's crowds storm the granaries.", pattern: /^Bread riots in (.+?): after (\d+) hungry years the capital's crowds storm the granaries\.$/, ja: "$1でパン暴動：飢えの年が$2年続き、首都の群衆が穀倉に押し寄せた。" },
  { sample: "Camp fever in A: armies on 2 fronts carry sickness home.", pattern: /^Camp fever in (.+?): armies on (\d+) fronts carry sickness home\.$/, ja: "$1で陣中熱：$2つの戦線の軍が病を故郷へ持ち帰った。" },
  { sample: "Autumn storms: gales drown 200 sailors of A.", pattern: /^Autumn storms: gales drown (\d+) sailors of (.+?)\.$/, ja: "秋の嵐：暴風が$2の水兵$1人を海に沈めた。" },
  { sample: "Capital moved: A shifts its seat of government from the frontier to Korvel.", pattern: /^Capital moved: (.+?) shifts its seat of government from the frontier to (.+?)\.$/, ja: "遷都：$1は政府を国境の都から$2へ移した。" },
  { sample: "Free city: the trade port Korvel breaks away from A and rules itself as B.", pattern: /^Free city: the trade port (.+?) breaks away from (.+?) and rules itself as (.+?)\.$/, ja: "自由都市：交易港$1が$2から離脱し、$3として自らを治め始めた。" },
  { sample: "Eternal rivalry: A and B, after a bitter war, become sworn rivals.", pattern: /^Eternal rivalry: (.+?) and (.+?), after a bitter war, become sworn rivals\.$/, ja: "宿命の敵：$1と$2は、苛烈な戦争を経て互いを宿敵と見なすようになった。" },
  { sample: "Eternal rivalry: A and B, after 2 wars, become sworn rivals.", pattern: /^Eternal rivalry: (.+?) and (.+?), after (\d+) wars, become sworn rivals\.$/, ja: "宿命の敵：$1と$2は、$3度の戦争を経て互いを宿敵と見なすようになった。" },
  { sample: "Rivalry fades: A and B let their old feud rest.", pattern: /^Rivalry fades: (.+?) and (.+?) let their old feud rest\.$/, ja: "宿敵関係の終わり：$1と$2は古い確執を水に流した。" },
  { sample: "Climate: a little ice age begins; harvests fail more often across the world.", pattern: /^Climate: a little ice age begins; harvests fail more often across the world\.$/, ja: "気候：小氷期が始まり、世界中で凶作が増える。" },
  { sample: "Climate: a warm era begins; harvests grow richer across the world.", pattern: /^Climate: a warm era begins; harvests grow richer across the world\.$/, ja: "気候：温暖期が始まり、世界中で豊作が増える。" },
  { sample: "Climate: the weather settles back to normal across the world.", pattern: /^Climate: the weather settles back to normal across the world\.$/, ja: "気候：天候は世界中で平年並みに戻った。" },
  { sample: "Pilgrimage: believers of A travel to Sunfaith's holy city in B.", pattern: /^Pilgrimage: believers of (.+?) travel to (.+?)'s holy city in (.+?)\.$/, ja: "巡礼：$1の信徒が、$3にある$2の聖都へ旅立った。" },
  { sample: "Resistance pledge: A vows to fight to the last against B.", pattern: /^Resistance pledge: (.+?) vows to fight to the last against (.+?)\.$/, ja: "徹底抗戦：$1は$2に対し、最後まで戦い抜くと誓った。" },
  { sample: "Partisans: the people of Korvel rise and drive A out of B's land.", pattern: /^Partisans: the people of (.+?) rise and drive (.+?) out of (.+?)'s land\.$/, ja: "パルチザン：$1の民が蜂起し、$2を$3の領土から追い出した。" },
  { sample: "Mutiny in A: unpaid troops refuse to march.", pattern: /^Mutiny in (.+?): unpaid troops refuse to march\.$/, ja: "反乱：$1の軍で、給料の出ない兵が行軍を拒んだ。" },
  { sample: "Mutiny in A: war-weary troops refuse to march.", pattern: /^Mutiny in (.+?): war-weary troops refuse to march\.$/, ja: "反乱：$1の軍で、戦争に疲れた兵が行軍を拒んだ。" },
  { sample: "Scorched earth: A burns Korvel rather than leave it to B.", pattern: /^Scorched earth: (.+?) burns (.+?) rather than leave it to (.+?)\.$/, ja: "焦土作戦：$1は$2を$3に渡すくらいなら、と焼き払った。" },
  { sample: "Phoenix city: A rebuilds Korvel from the ruins.", pattern: /^Phoenix city: (.+?) rebuilds (.+?) from the ruins\.$/, ja: "不死鳥の都市：$1が廃墟から$2を再建した。" },
  { sample: "Spring floods in A: the river bursts its banks at Korvel.", pattern: /^Spring floods in (.+?): the river bursts its banks at (.+?)\.$/, ja: "春の洪水（$1）：川が氾濫し$2が水に浸かった。" },
  { sample: "Tsunami in A: the sea surges over Korvel.", pattern: /^Tsunami in (.+?): the sea surges over (.+?)\.$/, ja: "津波（$1）：海が$2に押し寄せた。" },
  { sample: "Great wall: A raises a wall against B.", pattern: /^Great wall: (.+?) raises a wall against (.+?)\.$/, ja: "長城：$1が$2に対して城壁を築いた。" },
  { sample: "Eclipse in year 12: the sun goes dark and rival nations lower their banners in awe.", pattern: /^Eclipse in year (\d+): the sun goes dark and rival nations lower their banners in awe\.$/, ja: "$1年の日食：太陽が闇に沈み、敵対する国々も畏れて旗を下ろした。" },
  { sample: "Peace anniversary: A and B mark thirty years without war.", pattern: /^Peace anniversary: (.+?) and (.+?) mark thirty years without war\.$/, ja: "平和三十周年：$1と$2が戦争のない三十年を祝った。" },
  { sample: "Amnesty: A pardons its rebels to calm the people.", pattern: /^Amnesty: (.+?) pardons its rebels to calm the people\.$/, ja: "大赦：$1が反乱者を赦し、民心を鎮めた。" },
  { sample: "Buried hoard: A unearths a treasure in the ruins of Korvel.", pattern: /^Buried hoard: (.+?) unearths a treasure in the ruins of (.+?)\.$/, ja: "埋もれた財宝：$1が$2の廃墟で財宝を掘り当てた。" },
  { sample: "Harvest festival: A feasts on a bumper harvest.", pattern: /^Harvest festival: (.+?) feasts on a bumper harvest\.$/, ja: "収穫祭：$1が豊作を祝って宴を開いた。" },
  { sample: "Victory parade: A marches through its capital after taking 3 districts from B.", pattern: /^Victory parade: (.+?) marches through its capital after taking (\d+) districts from (.+?)\.$/, ja: "凱旋式：$1が$3から$2地区を得て、首都で凱旋行進を行った。" },
  { sample: "Revenge vow: A swears to win back its lost lands from B.", pattern: /^Revenge vow: (.+?) swears to win back its lost lands from (.+?)\.$/, ja: "復讐の誓い：$1が$2から失った土地を取り戻すと誓った。" },
  { sample: "Relic captured: A carries off the Sunstone of B.", pattern: /^Relic captured: (.+?) carries off the (Sunstone|Crown of Ash|Bell of Dawn|Iron Throne|Moon Chalice|Sword of Oaths) of (.+?)\.$/, ja: "聖遺物の奪取：$1が$3の聖遺物「$2」を持ち去った。" },
  { sample: "Relic returned: A gives back the relic of B as a gesture of friendship.", pattern: /^Relic returned: (.+?) gives back the relic of (.+?) as a gesture of friendship\.$/, ja: "聖遺物の返還：$1が友好の証として$2の聖遺物を返した。" },
  { sample: "Metropolis: Korvel in A becomes the largest city in the world.", pattern: /^Metropolis: (.+?) in (.+?) becomes the largest city in the world\.$/, ja: "大都市：$2の$1が世界最大の都市になった。" },
  { sample: "Rebuilt city: A raises Korvel again from its ashes.", pattern: /^Rebuilt city: (.+?) raises (.+?) again from its ashes\.$/, ja: "都市の再建：$1が灰の中から$2を再び築いた。" },
  { sample: "Folk hero: Mara leads the rising at Korvel and is hailed across A.", pattern: /^Folk hero: (.+?) leads the rising at (.+?) and is hailed across (.+?)\.$/, ja: "民衆の英雄：$1が$2の蜂起を率い、$3中で称えられた。" },
  { sample: "Statue raised: A honours Mara, hero of Korvel.", pattern: /^Statue raised: (.+?) honours (.+?), hero of (.+?)\.$/, ja: "像の建立：$1が$3の英雄$2を称える像を建てた。" },
  { sample: "Debt default: A can never repay B, and the loan is written off.", pattern: /^Debt default: (.+?) can never repay (.+?), and the loan is written off\.$/, ja: "債務不履行：$1は$2への借金を返せず、貸付は帳消しになった。" },
  { sample: "War memorial: A and B mourn the fallen after 3 years of war.", pattern: /^War memorial: (.+?) and (.+?) mourn the fallen after (\d+) years of war\.$/, ja: "戦没者の碑：$1と$2が$3年に及ぶ戦争の戦没者を悼んだ。" },
  { sample: "Sister cities: Korvel of A and Dunmar of B pledge friendship.", pattern: /^Sister cities: (.+?) of (.+?) and (.+?) of (.+?) pledge friendship\.$/, ja: "姉妹都市：$2の$1と$4の$3が友好を誓った。" },
  { sample: "Good omen in A: a white stag walks into the capital.", pattern: /^Good omen in (.+?): a white stag walks into the capital\.$/, ja: "吉兆（$1）：白い牡鹿が首都に歩み入った。" },
  { sample: "Good omen in A: a double rainbow crowns the harbour.", pattern: /^Good omen in (.+?): a double rainbow crowns the harbour\.$/, ja: "吉兆（$1）：二重の虹が港にかかった。" },
  { sample: "Good omen in A: the winter swans return early.", pattern: /^Good omen in (.+?): the winter swans return early\.$/, ja: "吉兆（$1）：冬の白鳥が早く戻ってきた。" },
  { sample: "Bad omen in A: the dawn turns blood red.", pattern: /^Bad omen in (.+?): the dawn turns blood red\.$/, ja: "凶兆（$1）：夜明けが血のように赤く染まった。" },
  { sample: "Bad omen in A: the wells run dry for a night.", pattern: /^Bad omen in (.+?): the wells run dry for a night\.$/, ja: "凶兆（$1）：一夜、井戸が干上がった。" },
  { sample: "Bad omen in A: crows gather over the palace.", pattern: /^Bad omen in (.+?): crows gather over the palace\.$/, ja: "凶兆（$1）：宮殿の上にカラスが群れた。" },
  { sample: "Relic dowry: A sends the Sunstone of B to C with the royal bride.", pattern: /^Relic dowry: (.+?) sends the (Sunstone|Crown of Ash|Bell of Dawn|Iron Throne|Moon Chalice|Sword of Oaths) of (.+?) to (.+?) with the royal bride\.$/, ja: "聖遺物の持参：$1が$3の聖遺物「$2」を王妃とともに$4へ送った。" },
  { sample: "Town charter: A founds the town of Korvel.", pattern: /^Town charter: (.+?) founds the town of (.+?)\.$/, ja: "都市憲章：$1が$2の町を興した。" },
  { sample: "Royal road: A links its capital to Korvel.", pattern: /^Royal road: (.+?) links its capital to (.+?)\.$/, ja: "王道の建設：$1が首都と$2を結んだ。" },
  { sample: "Locusts: a swarm strips the fields around Korvel in A.", pattern: /^Locusts: a swarm strips the fields around (.+?) in (.+?)\.$/, ja: "蝗害：$2の$1周辺で蝗の群れが畑を食い尽くした。" },
  { sample: "Defection: Korvel turns its back on A and joins B.", pattern: /^Defection: (.+?) turns its back on (.+?) and joins (.+?)\.$/, ja: "離反：$1が$2に背を向け、$3に加わった。" },
  { sample: "Pirates: corsairs gather off Korvel and prey on A's ships.", pattern: /^Pirates: corsairs gather off (.+?) and prey on (.+?)'s ships\.$/, ja: "海賊：$1沖に海賊が集まり、$2の船を襲い始めた。" },
  { sample: "Pirates crushed: A burns the corsair fleet off Korvel.", pattern: /^Pirates crushed: (.+?) burns the corsair fleet off (.+?)\.$/, ja: "海賊討伐：$1が$2沖の海賊船団を焼き払った。" },
  { sample: "Bridge: A spans the river at Korvel.", pattern: /^Bridge: (.+?) spans the river at (.+?)\.$/, ja: "架橋：$1が$2で川に橋を架けた。" },
  { sample: "Earthquake: the ground splits at Korvel in A.", pattern: /^Earthquake: the ground splits at (.+?) in (.+?)\.$/, ja: "地震：$2の$1で大地が裂けた。" },
  { sample: "Border market: A and B open a market at Korvel.", pattern: /^Border market: (.+?) and (.+?) open a market at (.+?)\.$/, ja: "国境市場：$1と$2が$3に市場を開いた。" },
  { sample: "Shipwreck: a storm sinks trading ships off Korvel, costing A 20.", pattern: /^Shipwreck: a storm sinks trading ships off (.+?), costing (.+?) (\d+)\.$/, ja: "難破：嵐で$1沖の交易船が沈み、$2は$3を失った。" },
  { sample: "Monastery: A founds a monastery at Korvel to calm its people.", pattern: /^Monastery: (.+?) founds a monastery at (.+?) to calm its people\.$/, ja: "修道院：$1が民心を鎮めるため$2に修道院を建てた。" },
  { sample: "Lighthouse: A lights a beacon at the port of Korvel.", pattern: /^Lighthouse: (.+?) lights a beacon at the port of (.+?)\.$/, ja: "灯台：$1が$2の港に灯台をともした。" },
  { sample: "Border fort: A raises a fort at Korvel facing B.", pattern: /^Border fort: (.+?) raises a fort at (.+?) facing (.+?)\.$/, ja: "国境の砦：$1が$3に面する$2に砦を築いた。" },
  { sample: "Harbor founded: A raises the port of Korvel.", pattern: /^Harbor founded: (.+?) raises the port of (.+?)\.$/, ja: "港の建設：$1が$2に港を築いた。" },
  { sample: "Arms for the resistance: A ships weapons to B.", pattern: /^Arms for the resistance: (.+?) ships weapons to (.+?)\.$/, ja: "抵抗への武器支援：$1が$2へ武器を送った。" },
  { sample: "Grand Games: A hosts a festival for B, C.", pattern: /^Grand Games: (.+?) hosts a festival for (.+?)\.$/, ja: "大祭典：$1が$2を招いて祭典を催した。" },
  { sample: "War loan: A lends 40 to war-torn B.", pattern: /^War loan: (.+?) lends (\d+) to war-torn (.+?)\.$/, ja: "戦時公債：$1が戦火にあえぐ$3に$2を貸し付けた。" },
  { sample: "Loan repaid: A settles its war debt to B.", pattern: /^Loan repaid: (.+?) settles its war debt to (.+?)\.$/, ja: "債務の完済：$1が$2への戦時債務を返し終えた。" },
  { sample: "Blaze in A: the drought lets a blaze sweep Korvel.", pattern: /^Blaze in (.+?): the drought lets a blaze sweep (.+?)\.$/, ja: "山火事：$1で干ばつのため炎が$2を襲った。" },
  { sample: "Brain drain: the scholar Orin leaves turbulent A for B.", pattern: /^Brain drain: the (scholar|artist) (.+?) leaves turbulent (.+?) for (.+?)\.$/, ja: "頭脳流出：$1$2が、混乱する$3を離れて$4へ移った。" },
  { sample: "Razed city: the conquerors of A burn Korvel to the ground.", pattern: /^Razed city: the conquerors of (.+?) burn (.+?) to the ground\.$/, ja: "都市の破壊：$1の征服者が$2を焼き払った。" },
  { sample: "Boomtown in A: prospectors raise the city of Korvel.", pattern: /^Boomtown in (.+?): prospectors raise the city of (.+?)\.$/, ja: "$1に新興都市：山師たちが$2の街を築いた。" },
  { sample: "Boomtown in A: the golden age founds the city of Korvel.", pattern: /^Boomtown in (.+?): the golden age founds the city of (.+?)\.$/, ja: "$1に新興都市：黄金時代が$2の街を興した。" },
  { sample: "Ghost town in A: the plague empties the city of Korvel.", pattern: /^Ghost town in (.+?): the plague empties the city of (.+?)\.$/, ja: "$1に廃都：疫病が$2の街を無人にした。" },
  { sample: "Prophecy in A: seers foretell a rise to greatness within 8 years.", pattern: /^Prophecy in (.+?): seers foretell a rise to greatness within (\d+) years\.$/, ja: "$1に予言が下った：$2年以内に大いなる繁栄が訪れるという。" },
  { sample: "Prophecy in A: seers foretell ruin within 8 years.", pattern: /^Prophecy in (.+?): seers foretell ruin within (\d+) years\.$/, ja: "$1に予言が下った：$2年以内に破滅が訪れるという。" },
  { sample: "Prophecy fulfilled in A: the seers' words of rise came true after 8 years.", pattern: /^Prophecy fulfilled in (.+?): the seers' words of (rise|ruin) came true after (\d+) years\.$/, ja: "$1の予言（$2）が$3年を経て現実となった。", map: { 2: (v) => (v === "rise" ? "繁栄" : "破滅") } },
  { sample: "Prophecy broken in A: the seers' words of ruin came to nothing after 8 years.", pattern: /^Prophecy broken in (.+?): the seers' words of (rise|ruin) came to nothing after (\d+) years\.$/, ja: "$1の予言（$2）は$3年を経ても外れに終わった。", map: { 2: (v) => (v === "rise" ? "繁栄" : "破滅") } },
  { sample: "Dynasty change in A: the House of Aldis ends after 40 years and the House of Belric takes the throne.", pattern: /^Dynasty change in (.+?): the House of (\w+) ends after (\d+) years and the House of (\w+) takes the throne\.$/, ja: "$1で王朝交代：$2家が$3年で途絶え、$4家が王位に就いた。" },
  { sample: "Constitutional reform in A: Aldis grants a constitution and the monarchy gives way to a republic.", pattern: /^Constitutional reform in (.+?): (\w+) grants a constitution and the monarchy gives way to a republic\.$/, ja: "$1で憲法改革：$2が憲法を授け、君主制は共和制に移った。" },
  { sample: "Reform in A: Aldis concedes new rights to calm the restless realm.", pattern: /^Reform in (.+?): (\w+) concedes new rights to calm the restless realm\.$/, ja: "$1で改革：$2が新たな権利を認め、不穏な国内を鎮めた。" },
  { sample: "Revolutionary wave: the revolt in A stirs unrest in B, C.", pattern: /^Revolutionary wave: the revolt in (.+?) stirs unrest in (.+)\.$/, ja: "革命の波：$1の反乱が$2に不穏を広げた。" },
  { sample: "Vassals stir: the shaky crown of A emboldens B, C.", pattern: /^Vassals stir: the shaky crown of (.+?) emboldens (.+)\.$/, ja: "属国がざわめく：$1の不安定な王位が$2を勢いづけた。" },
  { sample: "Meteor strike in A: a meteor falls on a district and 35% of its people die.", pattern: /^Meteor strike in (.+?): a meteor falls on a district and (\d+)% of its people die\.$/, ja: "$1の一地区に隕石が落ち、住民の$2%が死んだ。" },
  { sample: "Flood in A: the waters swallow a district and 15% of its people drown.", pattern: /^Flood in (.+?): the waters swallow a district and (\d+)% of its people drown\.$/, ja: "$1の一地区が水没し、住民の$2%が溺れた。" },
  { sample: "Wildfire in A: flames sweep a district and 10% of its people perish.", pattern: /^Wildfire in (.+?): flames sweep a district and (\d+)% of its people perish\.$/, ja: "$1の一地区を山火事が襲い、住民の$2%が命を落とした。" },
  { sample: "Blessing in A: a district flourishes and its people grow by 15%.", pattern: /^Blessing in (.+?): a district flourishes and its people grow by (\d+)%\.$/, ja: "$1の一地区が栄え、住民が$2%増えた。" },
  { sample: "Land moved in A: a district is handed to B.", pattern: /^Land moved in (.+?): a district is handed to (.+?)\.$/, ja: "$1の一地区が$2に譲り渡された。" },
  { sample: "Nation raised in A: B rises from a single district.", pattern: /^Nation raised in (.+?): (.+?) rises from a single district\.$/, ja: "$1の一地区から新国家$2が興った。" },
  { sample: "Divine plague in A: the gods send a sickness that takes 3% of the population.", pattern: /^Divine plague in (.+?): the gods send a sickness that takes (\d+)% of the population\.$/, ja: "$1に神罰の疫病が広がり、人口の$2%が失われた。" },
  { sample: "Divine earthquake in A: the ground splits, 2% of the population dies and repairs cost 60 cash.", pattern: /^Divine earthquake in (.+?): the ground splits, (\d+)% of the population dies and repairs cost (\d+) cash\.$/, ja: "$1を神の地震が襲い、人口の$2%が死に、復旧に$3の資金がかかった。" },
  { sample: "Divine locusts in A: a swarm devours 50% of the grain reserve.", pattern: /^Divine locusts in (.+?): a swarm devours (\d+)% of the grain reserve\.$/, ja: "$1にイナゴの群れが現れ、備蓄穀物の$2%を食い尽くした。" },
  { sample: "Divine golden age in A: the gods smile, unrest eases and 60 cash fills the treasury.", pattern: /^Divine golden age in (.+?): the gods smile, unrest eases and (\d+) cash fills the treasury\.$/, ja: "$1に神の恵みで黄金時代が訪れ、不満が和らぎ国庫に$2の資金が入った。" },
  { sample: "Divine bounty in A: the granaries overflow with a miraculous harvest.", pattern: /^Divine bounty in (.+?): the granaries overflow with a miraculous harvest\.$/, ja: "$1の穀倉が奇跡の豊作であふれた。" },
  { sample: "Divine discontent in A: whispers of rebellion spread among the people.", pattern: /^Divine discontent in (.+?): whispers of rebellion spread among the people\.$/, ja: "$1の民の間に反乱のささやきが広がった。" },
  { sample: "Divine enlightenment in A: the gods reveal secrets of war and craft, raising every research branch by 3 levels.", pattern: /^Divine enlightenment in (.+?): the gods reveal secrets of war and craft, raising every research branch by (\d+) levels\.$/, ja: "$1に神が戦と技の秘密を明かし、すべての研究分野が$2レベル上がった。" },
  { sample: "Divine peace in A: a calm descends upon the people.", pattern: /^Divine peace in (.+?): a calm descends upon the people\.$/, ja: "$1の民に静けさが降りた。" },
  { sample: "Ruler smitten in A: Aldis is struck down by the gods.", pattern: /^Ruler smitten in (.+?): (\w+) is struck down by the gods\.$/, ja: "$1の統治者$2が神に打たれて倒れた。" },
  { sample: "Land discovered in A: Captain Eldor sighted unclaimed Aurland.", pattern: /^Land discovered in (.+?): Captain (\w+) sighted unclaimed (\w+)\.$/, ja: "$1の船長$2が未開の地$3を発見した。" },
  { sample: "Expedition arrived in A: Captain Eldor reached Aurland, already known to others.", pattern: /^Expedition arrived in (.+?): Captain (\w+) reached (\w+), already known to others\.$/, ja: "$1の船長$2が既知の地$3に到達した。" },
  { sample: "Expedition lost in A: Captain Eldor and the ships bound for the unknown coast vanished at sea.", pattern: /^Expedition lost in (.+?): Captain (\w+) and the ships bound for the unknown coast vanished at sea\.$/, ja: "$1の船長$2と未知の海岸へ向かった船団が海で消息を絶った。" },
  { sample: "Colony founded in A: settlers raised an outpost at Aurland.", pattern: /^Colony founded in (.+?): settlers raised an outpost at (\w+)\.$/, ja: "$1の入植者が$2に前哨地を築いた。" },
  { sample: "Colony failed in A: settlers were driven from Aurland by its defenders.", pattern: /^Colony failed in (.+?): settlers were driven from (\w+) by its defenders\.$/, ja: "$1の入植者が先住の守り手に$2から追い払われた。" },
  { sample: "Colonial rivalry in A: B settled Aurland, a land first sighted by A.", pattern: /^Colonial rivalry in (.+?): (.+?) settled (\w+), a land first sighted by .+\.$/, ja: "$2が$1の先に発見していた$3に入植した。" },
  { sample: "Privateers in A: its privateers plundered the shipping of B.", pattern: /^Privateers in (.+?): its privateers plundered the shipping of (.+)\.$/, ja: "$1の私掠船が$2の商船を襲った。" },
  { sample: "Colony integrated in A: Aurland became an ordinary province.", pattern: /^Colony integrated in (.+?): (\w+) became an ordinary province\.$/, ja: "$1が$2を通常の州に統合した。" },
  { sample: "Colonial fever in A: fever struck the settlers at Aurland.", pattern: /^Colonial fever in (.+?): fever struck the settlers at (\w+)\.$/, ja: "$1の植民地$2の入植者を熱病が襲った。" },
  { sample: "Age of Discovery in A: it has been first to sight 3 unknown lands.", pattern: /^Age of Discovery in (.+?): it has been first to sight (\d+) unknown lands\.$/, ja: "$1が$2か所の未知の土地を最初に発見し、大航海時代を牽引している。" },
  { sample: "Treasure fleet lost in A: the Black Tide seized the tribute of Aurland.", pattern: /^Treasure fleet lost in (.+?): the (.+?) seized the tribute of (\w+)\.$/, ja: "海賊団「$2」が$3から$1へ向かう財宝船団を奪った。" },
  { sample: "Colony grew in A: Aurland became a thriving province.", pattern: /^Colony grew in (.+?): (\w+) became a (thriving province|colony|settlement)\.$/, ja: "$1の$2が$3に成長した。", map: { 3: (v) => ({ "thriving province": "繁栄する州", colony: "植民地", settlement: "入植地" })[v] ?? v } },
  { sample: "Colonial unrest in A: Aurland grows restless under distant rule.", pattern: /^Colonial unrest in (.+?): (\w+) grows restless under distant rule\.$/, ja: "$1の$2が遠い本国の統治に不満を募らせている。" },
  { sample: "Colonial self-rule in A: Aurland won wide self-rule.", pattern: /^Colonial self-rule in (.+?): (\w+) won wide self-rule\.$/, ja: "$1の$2が広い自治を得た。" },
  { sample: "Colonial revolt crushed in A: warships restored order in Aurland.", pattern: /^Colonial revolt crushed in (.+?): warships restored order in (\w+)\.$/, ja: "$1の軍艦が$2の秩序を回復し、反乱を鎮圧した。" },
  { sample: "Colonial independence in A: Aurland declared itself B.", pattern: /^Colonial independence in (.+?): (\w+) declared itself (.+)\.$/, ja: "$1の$2が$3として独立を宣言した。" },
  { sample: "Colonial independence granted in A: Aurland left as B by agreement.", pattern: /^Colonial independence granted in (.+?): (\w+) left as (.+) by agreement\.$/, ja: "$1の$2が合意のもと$3として独立した。" },
  { sample: "Naval supremacy in A: its fleet now rules the waves.", pattern: /^Naval supremacy in (.+?): its fleet now rules the waves\.$/, ja: "$1の艦隊が制海権を握った。" },
  { sample: "Naval supremacy passed in A: it now rules the waves, taking the title from B.", pattern: /^Naval supremacy passed in (.+?): it now rules the waves, taking the title from (.+)\.$/, ja: "$2から$1へ制海権が移った。" },
  { sample: "Naval supremacy lost in A: no fleet rules the waves any more.", pattern: /^Naval supremacy lost in (.+?): no fleet rules the waves any more\.$/, ja: "$1は制海権を失い、海を支配する艦隊はなくなった。" },
  { sample: "Pirate haven: the Black Tide took a base at Aurland.", pattern: /^Pirate haven: the (.+?) took a base at (\w+)\.$/, ja: "海賊団「$1」が$2に拠点を築いた。" },
  { sample: "Pirate raid in A: the Black Tide plundered the harbor.", pattern: /^Pirate raid in (.+?): the (.+?) plundered the harbor\.$/, ja: "海賊団「$2」が$1の港を略奪した。" },
  { sample: "Pirate tribute in A: paid the Black Tide to spare its ships.", pattern: /^Pirate tribute in (.+?): paid the (.+?) to spare its ships\.$/, ja: "$1は船を見逃してもらうため海賊団「$2」に貢いだ。" },
  { sample: "Pirates routed in A: its fleet destroyed the Black Tide at Aurland.", pattern: /^Pirates routed in (.+?): its fleet destroyed the (.+?) at (\w+)\.$/, ja: "$1の艦隊が$3の海賊団「$2」を壊滅させた。" },
  { sample: "Free port founded in A: the Black Tide proclaimed Aurland.", pattern: /^Free port founded in (.+?): the (.+?) proclaimed (\w+)\.$/, ja: "海賊団「$2」が自由港$3を宣言し、$1が成立した。" },
  { sample: "Sea battle in A: the Gale Sea fleets of A and B clashed; 3 ships were lost.", pattern: /^Sea battle in .+?: the (\w+ Sea) fleets of (.+?) and (.+?) clashed; (\d+) ships were lost\.$/, ja: "$1で$2と$3の艦隊が激突し、$4隻が失われた（先に挙げた国が勝利）。" },
  { sample: "A and B published opening peace conditions.", pattern: /^(.+) and (.+) published opening peace conditions\.$/, ja: "$1と$2が開戦時の和平条件を公表した。" },
  { sample: "A proposed peace to B: puppet government, 3 districts demanded, 1 offered, 5 weapons reparations.", pattern: /^(.+) proposed peace to (.+): (puppet government, )?(\d+) districts demanded, (\d+) offered, (-?\d+) weapons reparations\.$/, ja: "$1が$2に和平を提案した: $3要求$4地区・提示$5地区・兵器賠償$6。", map: { 3: (v) => (v ? "傀儡政権、" : "") } },
  { sample: "A revised its peace terms: 3 districts demanded, 5 weapons reparations.", pattern: /^(.+) revised its peace terms: (\d+) districts demanded, (-?\d+) weapons reparations\.$/, ja: "$1が和平条件を改定した: 要求$2地区・兵器賠償$3。" },
  { sample: "A and B found a mutual compromise: a longer truce and 4 weapons in reparations.", pattern: /^(.+) and (.+) found a mutual compromise: a longer truce and (\d+) weapons in reparations\.$/, ja: "$1と$2が妥協に達した: より長い休戦と兵器$3の賠償。" },
  { sample: "A and B signed peace (surrender); occupations and expeditionary troops returned.", pattern: /^(.+) and (.+) signed peace \((.+)\); occupations and expeditionary troops returned\.(.*)$/, ja: "$1と$2が講和した（$3）。占領地と派遣部隊は引き揚げた。" },
  { sample: "A and B signed a temporary mutual defense pact against C.", pattern: /^(.+) and (.+) signed a temporary mutual defense pact against (.+)\.$/, ja: "$1と$2が$3に対する一時的な相互防衛協定を結んだ。" },
  { sample: "A and B signed alliance.", pattern: /^(.+) and (.+) signed (alliance|trade|non-aggression|truce)\.$/, ja: "$1と$2が$3を結んだ。", map: { 3: treaty } },
  { sample: "A and B extended their truce by 300 days.", pattern: /^(.+) and (.+) extended their truce by (\d+) days\.$/, ja: "$1と$2が休戦を$3日延長した。" },
  { sample: "A broke the alliance treaty with B, damaging its credibility with other governments.", pattern: /^(.+) broke the (.+) treaty with (.+), damaging its credibility with other governments\.$/, ja: "$1が$3との$2条約を破り、他国からの信用を損なった。", map: { 2: treaty } },
  { sample: "A sent a diplomatic mission to B.", pattern: /^(.+) sent a diplomatic mission to (.+)\.$/, ja: "$1が$2へ外交使節を送った。" },
  { sample: "A and B: alliance expired.", pattern: /^(.+) and (.+): (alliance|trade|non-aggression|truce) expired\.$/, ja: "$1と$2の$3が失効した。", map: { 3: treaty } },
  { sample: "A issued an ultimatum to B for 3 claimed regions; negotiations last 30 ticks.", pattern: /^(.+) issued an ultimatum to (.+?)( for (\d+) claimed regions)?; negotiations last 30 ticks\.$/, ja: "$1が$2に最後通牒を突きつけた$3。交渉期間は30ティック。", map: { 3: (v) => (v ? "（要求地区" + v.replace(/\D+/g, "") + "）" : "") } },
  { sample: "A declared war on B (border dispute).", pattern: /^(.+) declared war on (.+) \((.+)\)\.$/, ja: "$1が$2に宣戦した（$3）。" },
  { sample: "A and B defused their crisis (talks).", pattern: /^(.+) and (.+) defused their crisis \((.+)\)\.$/, ja: "$1と$2が危機を回避した（$3）。" },
  { sample: "A betrayed a territorial settlement and attacked B; international trust fell.", pattern: /^(.+) betrayed a territorial settlement and attacked (.+); international trust fell\.$/, ja: "$1が領土の取り決めを破って$2を攻撃し、国際的な信頼が低下した。" },
  { sample: "A accepted 2 of 3 demanded districts to avert war.", pattern: /^(.+) accepted (\d+) of (\d+) demanded districts to avert war\.$/, ja: "$1が戦争を避けるため、要求$3地区のうち$2地区を受け入れた。" },
  { sample: "A delayed escalation while its border force assembled (50% in position).", pattern: /^(.+) delayed escalation while its border force assembled \((\d+)% in position\)\.$/, ja: "$1は国境部隊の集結を待って開戦を遅らせた（配置完了$2%）。" },
  { sample: "Troops from A and B confronted each other on their border. Diplomatic tension rose.", pattern: /^Troops from (.+) and (.+) confronted each other on their border\. Diplomatic tension rose\.$/, ja: "$1と$2の部隊が国境でにらみ合い、外交的緊張が高まった。" },
  { sample: "A embargoed trade with B.", pattern: /^(.+) embargoed trade with (.+)\.$/, ja: "$1が$2との貿易を禁輸した。" },
  { sample: "A lifted its embargo on B.", pattern: /^(.+) lifted its embargo on (.+)\.$/, ja: "$1が$2への禁輸を解除した。" },
  { sample: "A granted 8 cash to B.", pattern: /^(.+) granted (\d+(?:\.\d+)?) cash to (.+)\.$/, ja: "$1が$3に資金$2を供与した。" },
  { sample: "A sent 5 weapons to B.", pattern: /^(.+) sent (\d+) weapons to (.+)\.$/, ja: "$1が$3に兵器$2を送った。" },
  { sample: "A installed a puppet government in B.", pattern: /^(.+) installed a puppet government in (.+)\.$/, ja: "$1が$2に傀儡政権を樹立した。" },
  { sample: "A is no longer a subject of B.", pattern: /^(.+) is no longer a subject of (.+)\.$/, ja: "$1は$2の従属国ではなくなった。" },
  { sample: "A established a government in exile in B; 3 units escaped capitulation.", pattern: /^(.+) established a government in exile in (.+); (\d+) units escaped capitulation\.$/, ja: "$1が$2に亡命政府を樹立した。降伏を逃れた部隊は$3。" },
  { sample: "A's government in exile dissolved: no trusted ally can continue the liberation war.", pattern: /^(.+)'s government in exile dissolved: no trusted ally can continue the liberation war\.$/, ja: "$1の亡命政府は解散した。解放戦争を続けられる信頼できる同盟国がいない。" },
  { sample: "A's government returned to 3 liberated districts. A 20-day reorganization period begins.", pattern: /^(.+)'s government returned to (\d+) liberated districts\. A (\d+)-day reorganization period begins\.$/, ja: "$1の政府が解放された$2地区に帰還した。$3日間の再編期間が始まる。" },
  { sample: "A's government in exile relocated to B.", pattern: /^(.+)'s government in exile relocated to (.+)\.$/, ja: "$1の亡命政府が$2へ移った。" },
  { sample: "A founded a city in District 12.", pattern: /^(.+) founded a city in District (\d+)\.$/, ja: "$1が地区$2に都市を建設した。" },
  { sample: "A founded a parliamentary government led by Liberals, formerly in opposition in B.", pattern: /^(.+) founded a parliamentary government led by (.+), formerly in opposition in (.+)\.$/, ja: "$1が$2を指導者とする議会制政府を樹立した（以前は$3の野党）。" },
  { sample: "A built a port in District 7.", pattern: /^(.+) built a port in District (\d+)\.$/, ja: "$1が地区$2に港を建設した。" },
  { sample: "A completed irrigation in District 7.", pattern: /^(.+) completed irrigation in District (\d+)\.$/, ja: "$1が地区$2の灌漑を完成させた。" },
  { sample: "A lost its port construction site.", pattern: /^(.+) lost its (.+) construction site\.$/, ja: "$1が$2の建設地を失った。" },
  { sample: "A funded the restart of industry in District 7, halving the remaining recovery time.", pattern: /^(.+) funded the restart of industry in District (\d+), halving the remaining recovery time\.$/, ja: "$1が地区$2の産業再開に出資し、残りの復興期間が半分になった。" },
  { sample: "A founded Northern League.", pattern: /^(.+) founded (?!a )(.+)\.$/, ja: "$1が陣営「$2」を結成した。" },
  { sample: "A joined Northern League.", pattern: /^(.+) joined (.+)\.$/, ja: "$1が$2に加盟した。" },
  { sample: "Northern League dissolved after losing every recognized member government.", pattern: /^(.+) dissolved after losing every recognized member government\.$/, ja: "$1は承認された加盟政府をすべて失い、解散した。" },
  { sample: "A handed leadership of Northern League to B.", pattern: /^(.+) handed leadership of (.+) to (.+)\.$/, ja: "$1が$2の盟主を$3に譲った。" },
  { sample: "A succeeded B as leader of Northern League.", pattern: /^(.+) succeeded (.+) as leader of (.+)\.$/, ja: "$1が$2の後を継ぎ$3の盟主になった。" },
  { sample: "A left Northern League (expelled).", pattern: /^(.+) left (.+) \((.+)\)\.$/, ja: "$1が$2を離脱した（$3）。" },
  { sample: "A coordinated trade sanctions against B after aggression against a member.", pattern: /^(.+) coordinated trade sanctions against (.+) after aggression against a member\.$/, ja: "$1が加盟国への侵略を受け、$2への貿易制裁を調整した。" },
  { sample: "A mandatory faction call broke a prior truce.", pattern: /^A mandatory faction call broke a prior truce\.$/, ja: "義務的な陣営の参戦要請が既存の休戦を破った。" },
  { sample: "A asked B to join its defensive war against C.", pattern: /^(.+) asked (.+) to join its (defensive|offensive) war against (.+)\.$/, ja: "$1が$2に、$4に対する$3戦争への参戦を求めた。", map: { 3: side } },
  { sample: "A accepted the call to war against B.", pattern: /^(.+) (accepted|declined|rejected|withdrawn|expired) the call to war against (.+)\.$/, ja: "$1は$3に対する参戦要請を$2した。", map: { 2: status } },
  { sample: "A withdrew its call to war.", pattern: /^(.+) withdrew its call to war\.$/, ja: "$1が参戦要請を取り下げた。" },
  { sample: "A dispatched 3 volunteer units to B; the donor remains outside its wars.", pattern: /^(.+) dispatched (\d+) volunteer units to (.+); the donor remains outside its wars\.$/, ja: "$1が義勇部隊$2個を$3に派遣した。派遣元は戦争に参加しない。" },
  { sample: "3 surviving volunteer units returned to A.", pattern: /^(\d+) surviving volunteer units returned to (.+)\.$/, ja: "生き残った義勇部隊$1個が$2に帰還した。" },
  { sample: "A restricted unprotected religions outside the state faith, X.", pattern: /^(.+) restricted unprotected religions outside the state faith, (.+)\.$/, ja: "$1が国教$2以外の保護されない宗教を制限した。" },
  { sample: "A lifted its ban on other religions.", pattern: /^(.+) lifted its ban on other religions\.$/, ja: "$1が他宗教の禁止を解除した。" },
  { sample: "A banned Liberals. Underground organizing and domestic unrest are rising.", pattern: /^(.+) banned (.+)\. Underground organizing and domestic unrest are rising\.$/, ja: "$1が$2を禁止した。地下活動と国内の不満が高まっている。" },
  { sample: "A lifted its ban on Liberals. The movement can contest the next mandate.", pattern: /^(.+) lifted its ban on (.+)\. The movement can contest the next mandate\.$/, ja: "$1が$2の禁止を解除した。この運動は次の任期を争える。" },
  { sample: "A: election retained Liberals.", pattern: /^(.+): (election|royal succession) (retained|brought to power) (.+)\.$/, ja: "$1: $2で$4が$3。", map: { 2: (v) => (v === "election" ? "選挙" : "王位継承"), 3: (v) => (v === "retained" ? "続投した" : "政権を握った") } },
  { sample: "A ordered the forced expulsion of X residents.", pattern: /^(.+) ordered (the forced expulsion of|mass killings targeting) (.+) residents\.$/, ja: "$1が$3の住民に対する$2を命じた。", map: { 2: (v) => (v.startsWith("the") ? "強制追放" : "大量殺害") } },
  { sample: "A hosted: B granted military access and local logistics to C for 600 days.", pattern: /^(.+) granted military access and local logistics to (.+) for (\d+) days\.$/, ja: "$1が$2に軍の通行と現地補給を$3日間認めた。" },
  { sample: "A ended military access for B (expired); neutral visitors must leave.", pattern: /^(.+) ended military access for (.+) \((.+)\); neutral visitors must leave\.$/, ja: "$1が$2への軍の通行許可を終了した（$3）。中立の滞在者は退去しなければならない。" },
  { sample: "A completed Infantry / firepower level 2.", pattern: /^(.+) completed (.+) \/ (.+) level (\d+)\.$/, ja: "$1が$2の研究（$3）をレベル$4まで完成させた。", map: { 2: family } },
  { sample: "A began fielding generation 2 Tank equipment; supplied units refit gradually.", pattern: /^(.+) began fielding generation (\d+) (.+) equipment; supplied units refit gradually\.$/, ja: "$1が第$2世代の$3装備の配備を始めた。補給のある部隊は順次更新される。", map: { 3: family } },
  { sample: "Espionage: A stole firepower designs from B.", pattern: /^Espionage: (.+) stole (.+) designs from (.+)\.$/, ja: "諜報: $1が$3から$2の設計を盗み出した。", map: { 2: (v) => getBranchName(v) } },
  { sample: "Espionage: A spies were caught in B.", pattern: /^Espionage: (.+) spies were caught in (.+)\.$/, ja: "諜報: $1の密偵が$2で捕まった。" },
  { sample: "A licensed Tank / armor to B (+1.5 research; recipient retains its own development program).", pattern: /^(.+) licensed (.+) \/ (.+) to (.+) \(\+(.+) research; recipient retains its own development program\)\.$/, ja: "$1が$2（$3）を$4にライセンス供与した（研究+$5、受け手は独自開発も継続）。", map: { 2: family } },
  { sample: "A opened a joint peace conference covering 3 wars.", pattern: /^(.+) opened a joint peace conference covering (\d+) wars\.$/, ja: "$1が$2件の戦争を対象とする共同和平会議を開いた。" },
  { sample: "Joint peace signed in all 3 listed wars.", pattern: /^Joint peace signed in all (\d+) listed wars\.$/, ja: "挙げられた$1件すべての戦争で共同講和が成立した。" },
  { sample: "A delivered 2.0 / 3 steel in reparations to B.", pattern: /^(.+) delivered (\d+(?:\.\d+)?) \/ (\d+) (\w+) in reparations to (.+)\.( The shortfall damaged trust\.)?$/, ja: "$1が賠償として$5に$4を$2 / $3引き渡した。$6", map: { 4: resource, 6: (v) => (v ? "不足により信頼が損なわれた。" : "") } },
  { sample: "A and B exchanged 5 prisoners each while hostilities continued.", pattern: /^(.+) and (.+) exchanged (\d+) prisoners each while hostilities continued\.$/, ja: "$1と$2が戦闘が続く中で捕虜を各$3人交換した。" },
  { sample: "A demobilized 3 units; surviving personnel returned and equipment was partly recovered.", pattern: /^(.+) demobilized (\d+) units; surviving personnel returned and equipment was partly recovered\.$/, ja: "$1が$2個の部隊を動員解除した。生存した兵員は帰還し、装備は一部回収された。" },
  { sample: "A distributed emergency cash relief to households.", pattern: /^(.+) distributed emergency cash relief to households\.$/, ja: "$1が世帯への緊急の現金給付を行った。" },
  { sample: "Famine in A: only 70% of rations were supplied.", pattern: /^Famine in (.+): only (\d+)% of rations were supplied\.$/, ja: "$1で飢饉: 配給が必要量の$2%しか供給されなかった。" },
  { sample: "A's grain reserve will last about 40 more days at current harvest and ration levels.", pattern: /^(.+)'s grain reserve will last about (\d+) more days at current harvest and ration levels\.$/, ja: "$1の穀物備蓄は、現在の収穫と配給水準であと約$2日もつ。" },
  { sample: "A expanded its strategic grain reserve capacity.", pattern: /^(.+) expanded its strategic grain reserve capacity\.$/, ja: "$1が戦略穀物備蓄の容量を拡大した。" },
  { sample: "A sent 3.0 grain as relief to B.", pattern: /^(.+) sent (\d+(?:\.\d+)?) grain as relief to (.+)\.$/, ja: "$1が救援として$3に穀物$2を送った。" },
  { sample: "A promoted Liberals in B: support +3 points and closer relations.", pattern: /^(.+) promoted (.+) in (.+): support \+(\d+) points( and closer relations| at the cost of diplomatic tension)\.$/, ja: "$1が$3で$2を広めた: 支持+$4ポイント$5。", map: { 5: (v) => (v.includes("closer") ? "、関係が改善" : "、ただし外交的緊張が高まった") } },
  { sample: "A: domestic unrest rising (60/100).", pattern: /^(.+): domestic unrest (.+) \((\d+)\/100\)\.$/, ja: "$1: 国内の不満（$2）($3/100)。" },
  { sample: "A divided a province (3 regions in the new province).", pattern: /^(.+) divided a province \((\d+) regions in the new province\)\.$/, ja: "$1が州を分割した（新しい州は$2地区）。" },
  { sample: "A restored 3 liberated homeland districts to B.", pattern: /^(.+) restored (\d+) liberated homeland districts to (.+)\.$/, ja: "$1が解放した祖国の$2地区を$3に返還した。" },
  { sample: "A recovered 2 provinces after suppressing the uprising.", pattern: /^(.+) recovered (\d+) provinces after suppressing the uprising\.$/, ja: "$1が蜂起を鎮圧し、$2つの州を取り戻した。" },
  { sample: "A offered 2 regions to B in exchange for 3.", pattern: /^(.+) offered (\d+) regions to (.+) in exchange for (\d+)\.$/, ja: "$1が$3に$2地区を提示し、$4地区との交換を求めた。" },
  { sample: "A resented territorial losses to B (3 regions).", pattern: /^(.+) resented territorial losses to (.+) \((\d+) regions\)\.$/, ja: "$1は$2への領土喪失を恨んでいる（$3地区）。" },
  { sample: "A set B's food levy to 20% of its harvest.", pattern: /^(.+) set (.+)'s food levy to (\d+)% of its harvest\.$/, ja: "$1が$2の食料徴発を収穫の$3%に定めた。" },
  { sample: "A overlord integrated B after a period of common administration.", pattern: /^(.+) integrated (.+) (after both cabinets ratified the union|after a period of common administration)\.$/, ja: "$1が$2を統合した（$3）。", map: { 3: (v) => (v.includes("both") ? "両内閣が合邦を批准" : "共通行政の期間を経て") } },
  { sample: "A proclaimed its state faith.", pattern: /^(.+) proclaimed its (self-determination program|state faith)\.$/, ja: "$1が$2を宣言した。", map: { 2: (v) => (v === "state faith" ? "国教" : "民族自決計画") } },
  { sample: "A adopted common administration.", pattern: /^(.+) adopted (.+)\.$/, ja: "$1が$2を採用した。" },
  { sample: "5 prisoners returned from A to the manpower pool of B.", pattern: /^(\d+) prisoners returned from (.+) to the manpower pool of (.+)\.$/, ja: "捕虜$1人が$2から$3の人的資源に戻った。" },
  { sample: "A lost contact with 100 personnel when unit-1 broke.", pattern: /^(.+) lost contact with (\d+) personnel when (.+) broke\.$/, ja: "$3が崩壊し、$1は兵員$2人との連絡を失った。" },
  { sample: "A took 100 prisoners after unit-1 of B broke.", pattern: /^(.+) took (\d+) prisoners after (.+) of (.+) broke\.$/, ja: "$4の$3が崩壊し、$1が捕虜$2人を得た。" },
  { sample: "unit-1 of A broke and is withdrawing with 100 personnel.", pattern: /^(.+) of (.+) broke and is withdrawing with (\d+) personnel\.$/, ja: "$2の$1が崩壊し、兵員$3人とともに撤退している。" },
  { sample: "unit-1 of A rallied with 100 personnel and returned to service.", pattern: /^(.+) of (.+) rallied with (\d+) personnel and returned to service\.$/, ja: "$2の$1が兵員$3人で立て直し、戦列に復帰した。" },
];

/**
 * Translates a simulation event message for display.
 *
 * @param language The UI language.
 * @param message The English message produced by the simulation.
 * @returns The Japanese text when a rule matches, otherwise the original message.
 */
export function translateEventMessage(language: UiLanguage, message: string): string {
  if (language === "en") return message;
  const fixed = SIM_TEXT_JA[message];
  if (fixed) return fixed;
  for (const rule of EVENT_RULES) {
    const match = rule.pattern.exec(message);
    if (!match) continue;
    return rule.ja.replace(/\$(\d)/g, (_, index: string) => {
      const value = match[Number(index)] ?? "";
      return rule.map?.[Number(index)]?.(value) ?? value;
    });
  }
  return message;
}

/**
 * Translates a simulation-generated sentence (event, issue or reason) in the active UI language.
 *
 * @param message The English text produced by the simulation.
 * @returns The localized text, or the original when no translation exists.
 */
export function translateSimText(message: string): string {
  return translateEventMessage(getUiLanguage(), message);
}
