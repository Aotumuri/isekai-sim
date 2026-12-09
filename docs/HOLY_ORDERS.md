# Holy orders

[日本語](HOLY_ORDERS.ja.md)

A nation whose state faith is zealous can raise a holy order (`updateHolyOrders` in `src/sim/holy-orders.ts`, state in `world.holyOrders`). Reviews run once per in-world year while diplomacy and political turbulence are enabled.

- **Founding.** A nation with at least three provinces and a state faith with zeal 50 or more founds the "Order of <faith>" with a 20% chance per year (`order-founded`). Each nation has at most one order.
- **Tithe.** Each year the nation pays 8 cash if its treasury holds at least 80; the order then gains 1 strength (up to 10). Otherwise it loses 1.
- **Effects.** Every strength point removes 0.8 domestic unrest pressure each year, and while the nation is at war the order donates 2 cash per strength point. A strong order (5+) sometimes makes a headline when it rides (`order-rides`).
- **Disbanding.** The order is dissolved (`order-disbanded`) when its strength reaches 0, or when the nation falls or no longer follows the order's faith.
