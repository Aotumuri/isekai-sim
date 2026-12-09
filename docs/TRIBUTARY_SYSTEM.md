# Tributary system

[日本語](TRIBUTARY_SYSTEM.ja.md)

A power that dwarfs a neighbour can draw it into a tributary relationship (`updateTribute` in `src/sim/tribute.ts`). Reviews run once per in-world year while diplomacy is enabled. State lives in `world.tributes`.

- **Establishing.** A free, active nation with at least three times a neighbour's military strength and 1.5 times its land draws it in with a 20% chance per year (`tribute-established`). A power holds at most three tributaries, and faction partners or subjects are never drawn in.
- **Tribute.** Each year the tributary pays 5% of the cash above 40 to its overlord. In return it is protected from the overlord (`isDiplomaticallyProtected`), tension is reset and its opinion of the overlord rises by 3 up to 40.
- **Ending.** A tributary throws off tribute (`tribute-ended`) when its strength reaches 60% of the overlord's, its opinion falls under −20, the two go to war, or either state falls. The break costs 15 opinion and adds 40 tension, so a former tributary often becomes an enemy.
