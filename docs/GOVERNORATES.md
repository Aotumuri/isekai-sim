# Governorates

[日本語](GOVERNORATES.ja.md)

Land gained in a peace settlement is annexed with a resistance that fades over time (`src/sim/annexation.ts`). Once an owner holds three or more such districts that have not settled (resistance of 5% or more), `updateGovernorates` (`src/sim/governorates.ts`) places them under a **governorate**: a named, semi-autonomous administration run by a governor. Reviews run once per in-world year while political turbulence is enabled.

- **Settling.** Each year a governorate lowers the resistance of its districts by 6% scaled by its loyalty. When average resistance drops below 5% the governorate is integrated and becomes ordinary provinces (`governorate-integrated`).
- **Loyalty** moves toward the settledness of its districts, plus a bonus when self-rule is 50 or more, minus 40% of the owner's domestic unrest.
- **Revolt.** Below 30 loyalty a governorate rises with a 60% chance per year (`governorate-revolt`): its districts regain 25% resistance and the owner gains 25 unrest pressure. An owner whose cooperation is 0.5 or more concedes wider self-rule (`governorate-self-rule`: +30 self-rule, +25 loyalty); any other owner cracks down and appoints a new governor (`governorate-crackdown`: +15 loyalty).
- **Independence.** A governorate that has revolted twice breaks away as a new nation (`governorate-independence`) instead of the concession or crackdown. A cooperative owner (0.5+) lets it go by agreement with +30 opinion; any other owner fights a war of independence (cause `colonial-independence`). Skipped when the governorate holds the owner's capital or the transfer is blocked. Each year a governorate also has a 40% chance of a nationalist surge that cuts its loyalty by 60, so even settled ones can rise.
- Names and governors are drawn deterministically in the Latin alphabet. The politics drawer lists a nation's governorates with their governor, district count, loyalty and self-rule.
