# Divine intervention and nation possession

The world runs fully on its own by default. Two opt-in modes let a person step in; leaving both closed keeps the idle simulation exactly as before.

## Modes

| Mode | How to enter | Effect |
| --- | --- | --- |
| Observer (default) | Do nothing | The world evolves without input. |
| Possession | Select a nation, press **Take control** | The existing nation-play panels (diplomacy, military, government) control that nation. **Return to observer mode** or the AI-delegation checkbox hands it back. |
| God mode | Open the **God mode** panel (bottom left) with a nation selected | Invoke a one-shot power on that nation. |

Powers cost faith points (start 5, cap 10, +1 per 30 in-world days), so a god cannot spam them. Costs are in `DIVINE_POWER_COSTS`.

## God powers (`src/sim/divine-powers.ts`)

`invokeDivinePower(world, nationId, power)` applies the effect immediately and writes a chronicle entry (`Divine ...` / `Ruler smitten ...`, translated in `src/app/event-translation.ts`).

| Power | Effect |
| --- | --- |
| plague | Kills 3% of the population. |
| earthquake | Kills 2% and costs repair cash. |
| locusts | Devours half the grain reserve. |
| golden-age | Adds cash and eases unrest. |
| bounty | Adds a year of harvest to the grain reserve. |
| unrest / calm | Raises / lowers domestic unrest by 30. |
| incite-war | The nation attacks the neighbor that likes it least (if a war is possible). |
| peace | Ends every war the nation fights. |
| smite-ruler | Kills the ruler; an heir takes over, with a 50% chance the succession is disputed (which can spawn pretenders and wars). |

```mermaid
sequenceDiagram
  participant UI as divine-controls.ts
  participant P as divine-powers.ts
  participant W as WorldState
  UI->>P: invokeDivinePower(world, selectedNation, power)
  P->>W: change population / treasury / unrest / ruler
  P->>W: recordSimulationEvent(...)
```
