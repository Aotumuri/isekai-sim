# Research Cooperation and Diffusion

Two mechanisms speed up national science without spending extra materials. Both are applied in `advanceResearch` in `src/sim/research.ts`.

- **Research pacts** (`research` treaty): friendly nations that both run research programs sign a five-year pact (opinion of at least 25, 10 influence). Each active pact adds 20% to the nation's science output, for up to three partners.
- **Technology diffusion**: a nation whose total research level trails the world leader gains 2% science output per missing level, capped at 30%. The leader total is refreshed every accounting cycle. This lets laggards catch up and keeps the leader title contestable, which feeds the `tech-leader` chronicle headline.

Both bonuses add to one multiplier: `1 + pactBonus + diffusionBonus`.

## Doctrine affinity and scholars

- **Doctrine affinity**: each national doctrine favors three research branches (see `DOCTRINE_PREFERRED_BRANCHES`). Progress in those branches is 25% faster, and the research tab marks them with a star. Over time this gives nations a recognizable specialty, shown in the research tab and celebrated by `research-first` chronicle headlines.
- **Scholars**: every active nation also earns a small material-free amount of progress each cycle on its leading program's top-priority branch, scaled by city count and innovation. Nations without steel or copper therefore still advance slowly. It does not count as science output and consumes nothing.
- **Costs**: a branch's first level costs 45 science and each existing level adds 35, plus a small surcharge per level across all branches.

## Technology gap in battle

Raw equipment multipliers (firepower, reliability, handling, armor) are only part of the picture. `resolveBattle` also rates each side's tech tier (`src/sim/tech-gap.ts`): the damage-weighted mean level of firepower, reliability, handling and, for tanks and warships, armor. A side that leads gains an edge of `(1 + 0.45 × lead)²` (lead capped at 12 generations), split evenly between dealing more damage and taking less. Because battles follow a square law in unit count, a backward army needs about 1.5x the units to match a one-generation lead, 2.7x for three, 4.8x for six and 8.5x for ten.

## Espionage

Every 90 accounting cycles (staggered per nation), a nation at war tries to steal designs from an enemy that leads it in some branch. A 40% roll steals designs worth 40% of the next level in the branch with the widest gap, announced as an `espionage` chronicle headline. A failed attempt is logged and costs the thief 8 opinion with the victim. Nations with nothing to steal never spy. See `src/sim/tech-theft.ts`.
