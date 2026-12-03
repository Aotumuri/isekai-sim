# Secret pacts and alliance chains

## Secret pacts

With political turbulence on, each year (`updateSecretPacts`, `src/sim/secret-pacts.ts`) there is a 20% chance that two friendly nations (opinion at least 10, no alliance, not at war) with a common rival (each with opinion of the target at most -10, no alliance with it) sign a hidden pact against that rival. At most three pacts exist at once, none involving a subject nation, and a pact lasts 20 years. Signing produces **no headline**.

A pact is revealed in one of two ways:

- **Honoured**: one party goes to war with the target and the other joins it (`defensive-alliance` cause, call depth 1) with a `secret-pact-honoured` headline.
- **Leaked**: each year a pact has a 12% chance of being exposed in peacetime (`secret-pact-leaked`); the target loses 15 opinion toward both parties.

## Alliance chains

`updateDiplomaticCrises` used to let allies defend a directly attacked state only. With political turbulence on, defensive-alliance wars now call the allies of the other side too, up to `MAX_ALLIANCE_CALL_DEPTH` (3) steps from the original war (`WarState.callDepth`). A local quarrel can therefore grow into the general wars that the existing `world-war` headline announces.

## Coalitions

Each year (`updateCoalitions`, `src/sim/coalitions.ts`), when one power holds at least 1.4 times the land of the runner-up, every pair of non-subject nations with opinion of it at or below 0 that are not at war gains 6 opinion and 4 trust toward each other, which pushes them toward alliances. The first coalition against a given power (and again after 12 years) is announced with a major `coalition` headline.
