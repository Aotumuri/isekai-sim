# Commerce

[日本語](COMMERCE.ja.md)

The commerce systems (`src/sim/commerce*.ts`, `market-prices.ts`, `trade-hubs.ts`, `trade-disputes.ts`, `economic-cycles.ts`, `merchant-guilds.ts`, `mercenaries.ts`) turn the existing resource trade (`international-trade.ts`) into visible history. They run only while trade and diplomacy are enabled. State lives in `world.commerce`. Quarterly work (every 9 slow ticks) covers prices, blockades and mercenary reinforcement. The yearly review (every 36 slow ticks) runs in this order: trade disputes, hubs, economic cycles, guilds, mercenaries.

```mermaid
flowchart LR
  Deal[Delivered trade deal] --> Traffic[Port traffic and partner volume]
  Traffic --> Hubs[Trade hubs]
  Hubs --> Tolls[Tolls on foreign traders]
  Hubs --> Guilds[Merchant guilds]
  Hubs --> Blockade[Blockades by enemy fleets]
  Tolls --> Grievance[Grievance]
  Blockade --> Grievance
  Grievance --> Embargo[Embargo]
  Embargo --> War[Trade war]
  Prices[Market prices] --> Deal
  Hubs --> Cycles[Boom and depression]
  Cycles --> Revenue[Tax revenue and unrest]
  War --> Mercs[Mercenary companies]
```

## Market prices

Seven commodities (steel, fuel, weapons, copper, rubber, tungsten, food) have a price multiplier that moves every quarter toward a target set by the world: wars raise weapons, fuel and steel, droughts raise food, and heavy buying of a resource (up to +0.3) and each blockaded hub (+0.1, up to +0.4) lift prices, and a random supply shock (3% per quarter and commodity) can double or halve a price for six quarters. Trade deals, grain sales and industrial purchases use `getTradeValue`, so prices change what trade costs. A price that reaches 1.6x or falls to 0.65x is announced once as a `price-surge` or `price-crash` headline.

## Trade hubs, tolls and blockades

Each delivered deal adds its value to the traffic of both end ports (traffic decays 12% a year). A port or city with enough traffic rises as a **hub** (`hub-rose`, a gold ring on the map), up to one third of the active nations. A hub earns its owner 6% of its traffic each year and charges foreign traders a **toll** (6% to 25%, rising while traffic grows). A toll of 15% or more is announced as `toll-hike`. A hub without traffic fades (`hub-faded`), and a conquered hub changes hands (`hub-captured`).

Every quarter, a hub whose owner is at war is **blockaded** when enemy warships in or beside it outgun the owner's by more than 20% (`blockade-began`, a red ring, traffic falls 25% per quarter, `blockade-lifted` when it ends). The hub's trade partners resent the blockader.

Towns trade on their own too: every year each city, port (x1.5) and capital (x1.3) adds 4 traffic per point of regional population, so hubs, guilds and fairs also emerge in small worlds where few shipments are made.

## Trade disputes

Tolls and blockades raise grievance. A trader whose grievance reaches 25 embargoes the offender (`trade-embargo`, lifted after four years or when tempers cool). If grievance stays at 40 or more with tension at 45 or more, a strong enough trader may start a war with the cause `trade-dispute` ("over tolls and blockades"). When one starts, every other nation that pays tolls to the same offender with grievance of 25 or more has a 50% chance to join the war against it (`joinTradeWar`).

## Economic cycles

Each nation has a health score that mixes harvest weather, hubs, blockades, wars and the health of its trade partners, plus a seed-based random term. Its phase (boom, stable, recession, depression) scales tax revenue (x1.2, x1, x0.85, x0.65) and moves domestic unrest. At most one boom or depression headline appears per year, and when 30% of all nations slump or boom together the world gets a `world-depression` or `world-boom` headline.

## Merchant guilds

A busy hub founds a guild (`guild-founded`). The guild's wealth grows with traffic and its influence with prosperity. In a war, the guild lends to a poor owner (`guild-loan`) and is repaid with interest, or the debt ends in `guild-default`. A guild with high influence (55 or more) wins a tax cut from rates above 10% (`guild-lobby`). When its hub is lost, it moves to another hub (`guild-moved`) or dissolves (`guild-dissolved`).

## Mercenaries

While wars rage, free companies form (`mercenary-founded`). A nation that is outgunned by its enemies and can afford the wage hires one for three years (`mercenary-hired`); every quarter the company refills the weakest land units of its employer. It costs its wage each year and may lose strength in war (`mercenary-destroyed`). An unpaid company switches to a richer enemy (`mercenary-defected`) or plunders its employer and leaves (`mercenary-plunder`).

A company that stays without an employer for 3 years has a 40% yearly chance to turn bandit (`mercenary-bandits`): it disbands, a random nation loses 8% of its treasury and gains 8 unrest.

## Customs unions

Trading partners with a decayed trade volume of 150 or more and opinion of 40 or more form a customs union with a 25% yearly chance (`customs-union`): hub tolls between them are waived. The union ends (`customs-union-ended`) in war, under an embargo or when opinion falls below 0.

### Trade leagues

Customs-union partners form a **trade league** (`updateTradeLeagues` in `src/sim/trade-leagues.ts`, `world.tradeLeagues`; `league-founded`). A league has three to six members and each nation belongs to at most one, so a world holds several rival leagues. Every year a league admits the free nation most linked to it while it has room, drops members that lost all their unions and dissolves below three members (`league-dissolved`). Each member earns 3 cash per other member (at most 12) and gains 1 opinion of each fellow member.

**Rivalry.** Members of different leagues that border each other lose 1 opinion a year, and each pair of bordering leagues has an 8% yearly chance of a **trade war** (`trade-war`): the league with the larger treasury takes up to 5 cash from every member of the other.

## Loans

Every year, a nation at war with a treasury below 30 can borrow from a rich peaceful friend (treasury of 150 or more, opinion 50 or more, and an alliance, trade treaty or faction tie): 30% of the lender's treasury up to 60, repaid with 20% interest from 40% of the borrower's treasury each year (`war-loan`). A loan unpaid after six years is a `loan-default`, with +30 grievance and -30 opinion.

## Trade fairs

A busy hub (traffic 120 or more, not blockaded) hosts a fair with a 5% yearly chance (`trade-fair`): the host gains 20 cash and 30 traffic, and every trade partner gains 5 opinion toward it.

## Price drag

Food above 1.4x drags every economy down by 0.3, and weapons above 1.5x drags nations at war by 0.2.

## Bankruptcy

A nation whose treasury stays below 3 for three yearly reviews goes bankrupt (`state-bankruptcy`): its land units lose 15% manpower to desertion and domestic unrest rises by 15.

## Sea raids

Every quarter, each maritime shipment in transit has a 1% chance per sea region of its route (at most 25%) of being plundered by raiders (`shipment-raided`); a warship of either trader on the route cuts that risk by 80%. The cargo is lost. This is separate from the pirate havens of the frontier systems.

## UI

Shipments in transit appear on the map as faint route lines with a moving dot (blue at sea, tan on land). The **Markets & Commerce** panel in the left dock shows price sparklines, hubs (click to select the owner), guilds, free companies and the economic mood. All text is localized in English and Japanese; nation and company names stay alphabetic.

## Tuning

`test/diagnostics/commerce-frequency.ts <seed> <years> [full]` counts commerce headlines per kind. Frequent kinds have cooldowns (`HEADLINE_COOLDOWNS`, price headlines two years, a pair's dispute embargo eight years) so the feed shows commerce a few times a year without flooding it.

## Free cities

Each year a trade hub that has carried at least 150 in traffic, outside its owner's capital, has a 6% chance to break away when the owner holds 5 or more districts and its unrest is 50 or higher (`src/sim/free-cities.ts`). The hub's district becomes a new nation, the owner's unrest drops by 15 and a `Free city` entry is recorded.
