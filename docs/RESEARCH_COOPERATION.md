# Research Cooperation and Diffusion

Two mechanisms speed up national science without spending extra materials. Both are applied in `advanceResearch` in `src/sim/research.ts`.

- **Research pacts** (`research` treaty): friendly nations that both run research programs sign a five-year pact (opinion of at least 25, 10 influence). Each active pact adds 20% to the nation's science output, for up to three partners.
- **Technology diffusion**: a nation whose total research level trails the world leader gains 2% science output per missing level, capped at 30%. The leader total is refreshed every accounting cycle. This lets laggards catch up and keeps the leader title contestable, which feeds the `tech-leader` chronicle headline.

Both bonuses add to one multiplier: `1 + pactBonus + diffusionBonus`.
