# National unification

[日本語](NATIONAL_UNIFICATION.ja.md)

Bordering nations of one people can unite peacefully (`updateNationalUnification` in `src/sim/national-unification.ts`). Reviews run once per in-world year once twenty years have passed, while political turbulence is enabled.

- **Eligibility.** Two bordering, free (non-subject) nations at peace, whose people are mostly (50% or more) of the same dominant ancestry, with opinion 55+ and trust 50+ of each other and rulers whose cooperation is 0.5 or more.
- **Union.** An eligible pair unites with a 6% chance per year, at most one pair a year. The smaller nation joins the larger (`National unification` headline, kind `national-unification`): its land, forces, stores and treasury pass over (the `unification` transfer in `territory-transfer.ts`) and it leaves any faction.
