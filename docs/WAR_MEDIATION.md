# War mediation

[日本語](WAR_MEDIATION.ja.md)

Once a year while diplomacy is enabled (`updateWarMediation`, `src/sim/war-mediation.ts`), each war that has lasted at least 730 days has a 30% chance of being mediated. The mediator is the largest independent nation that is at war with neither side, has cooperation of 0.6 or more and trust of 45 or more with both belligerents. Both sides gain 15 war fatigue (which makes peace talks likelier) and think 3 points better of the mediator. The chronicle records a `mediation` headline.
