# Federations

[日本語](FEDERATIONS.ja.md)

A faction (`src/sim/factions.ts`) whose members stay close for a long time federates (`updateFederations` in `src/sim/federations.ts`). Reviews run once per in-world year (36 slow ticks) while diplomacy is enabled.

- **Forming.** A faction at least eight years old, with at least two active members whose average opinion and trust are 45 or more, federates with a 5% chance per review. It is renamed "<leader> Federation" (`faction.federalSince` records the slow tick), and a `federation-formed` headline (also a banner) announces it. Members' form of government becomes *federation* (see [Rulers](RULERS.md)), with an elected chancellor.
- **Bonds.** Each year the members' mutual opinion and trust are kept at 70 or more and tension is reset. Faction partners can never declare war on each other (`isDiplomaticallyProtected`).
- **Common market.** Each member earns 6 cash per year for every other member.
- **Secession.** A member whose domestic unrest pressure is 60 or more leaves with a 20% chance per review (`federation-secession`). When fewer than two members remain, the federation dissolves (`federation-dissolved`) and the survivors remain an ordinary faction.
- **Presidency.** Every four years the council elects a new president from the other members (`federal-presidency` headline): bigger and better-liked members are favoured, with a seeded swing, so the chair of the federation changes hands.
- **Bailout.** A member with 50 or more unrest pressure is steadied each review by the richest peer holding at least 130 cash: 30 cash moves over and the unrest drops by 20 (`federal-bailout` headline), so many strains never reach the secession threshold.

## Federal layer

A federation is more than a label: it has a federal government above its member states (`src/sim/federal-union.ts`, state in `faction.federal`). Member states stay full nations with their own names, territory and rulers; the federal layer decides how much power they share.

- **Autonomy** (0–100, starts at 50) is the members' self-rule. Below 30 every member gains 4 unrest pressure a year (resentment of the centre). Secession chance rises with autonomy (20% at 50, up to 30% at 100). A secession scare adds 10 autonomy.
- **Federal fund.** Each year every member pays a levy on the cash above 60: 1% at full autonomy up to 5% at none. The fund finances investment and is shared among the survivors if the federation dissolves.
- **Federal council.** Each year the members vote on an act, by character and unrest: *centralise* (−12 autonomy), *devolve* (+12 autonomy) or *invest* (spend 60 from the fund, shared among members, −5 unrest each). The plurality wins, ties by a seeded roll; the losing side gains 6 unrest. Headline `federal-act`.
- **Confederation.** At 70 autonomy or more the union is renamed "<leader> Confederation"; below 70 it becomes a Federation again (`federal-reform`).
- **Accession.** A free, cooperative outsider that likes the members (average opinion 35+) accedes with a 15% yearly chance, up to six members (`federal-accession`).
- **Map.** Borders between member states of one federation are drawn as a light-gold federal line over the national borders, and a "★ Federal capital" label sits under the capital city of the president's nation (it moves with each new president).
- **Federal army.** A federation always defends an attacked member state (the defensive obligation is mandatory whatever the charter says), and each year the fund pays a 25-cash war chest to every member at war (`federal-mobilization`).
- **More acts.** The council can also found a *customs union* (the common market doubles) and a *federal court* (members with 25+ unrest back it; it clears grievances between members and cuts secession chance by 8 points). Each is passed once.
- **Unification.** A union kept at 14 autonomy or less for three consecutive reviews merges into a single state: each year the smallest member at peace and with 60+ opinion of the leader is absorbed by the president's nation (`federal-unification`), its land, forces and treasury passing over (`territory-transfer.ts` reason `unification`). When one member is left the federation dissolves.
