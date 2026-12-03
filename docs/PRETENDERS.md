# Pretenders

A disputed succession in a non-elected government (`installHeir` in `src/sim/rulers.ts`) can raise a **pretender** (`raisePretender`, `src/sim/pretenders.ts`). The rival claimant shelters at the court of the most hostile active nation that has aggression of at least 0.35, opinion of the throne nation at most 20, no subject status and no war with it. A `pretender-sheltered` headline names both nations.

Every year (`updatePretender`) after a two-year delay the backer may go to war ("succession" cause): 15% a year, or 40% when domestic unrest is at least 40 or the ruler is a child under regency. A `pretender-war` headline appears.

When that war ends, the claimant wins if the throne nation's capital fell or it lost macro regions during the war. The pretender is then crowned (`crownPretender`): domestic unrest falls by 20, the backer gains 30 opinion and 20 trust, a dynastic treaty is proposed and a `pretender-crowned` headline appears. Otherwise, or after 15 years without a war, or when the backer vanishes, the claim fades (`pretender-faded`).
