# Divine intervention and nation possession

The world runs fully on its own by default. Two opt-in modes let a person step in; leaving both closed keeps the idle simulation exactly as before.

## Modes

| Mode | How to enter | Effect |
| --- | --- | --- |
| Observer (default) | Do nothing | The world evolves without input. |
| Possession | Select a nation, press **Take control** | The existing nation-play panels (diplomacy, military, government) control that nation. **Return to observer mode** or the AI-delegation checkbox hands it back. |
| God mode | Open the **God mode** panel (bottom left) with a nation selected | Invoke a one-shot power on that nation. |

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

## Map tools

Sandbox-style tools with no cost. Press a tool in the God mode panel (or Alt+1..9; Escape disarms) to arm it, then click a district on the map (press it again to disarm). Implemented by `useDistrictTool`.

| Tool | Effect |
| --- | --- |
| meteor / flood / wildfire | Kills 35% / 15% / 10% of the district's people. |
| volcano | Kills 25% of the district's people. |
| city | Founds a city in a district without a building. |
| volcano | Kills 25% of the district's people. |
| city | Founds a city in a district without a building. |
| ally / marry / declare-war | Between the selected nation and the owner of the clicked district: a decreed alliance, a royal marriage, or a war (truces and treaties are ignored). |
| blessing | Grows the district's population by 15%. |
| annex | Hands the district to the currently selected nation (select the receiver first, then click the district). |
| settle | 30% of the district becomes people of the selected nation (ancestry, culture, faith). |
| sink | Drowns a land district: it leaves its nation, people and buildings vanish, land units are lost (capitals and a nation's last district are protected). |
| raise | Turns a sea district into unclaimed land. |
| found-nation | Splits the district off as a brand-new nation. |

## World actions

The panel's **World** section restarts the page: **New world** returns to the scale chooser, and **Replay this seed** reloads the same map with `?seed=<worldSeed>` so history starts again from year 0 (a `seed` query parameter works on any `?map=` URL). Live worlds are not serialized, so god edits are not saved.

## Chronicle

Every intervention appears as a `divine` chronicle entry (shown in the cinematic tour as a highlight, translated to Japanese by `event-translation.ts`). The keyboard hints are listed in the HUD key lines.

## Random interventions and effects

The **Random interventions** checkbox (off by default) fires a random meteor, flood, wildfire, volcano, blessing or city every 120 in-world days, picked deterministically from the world seed (`setChaos` / `runChaos`). Every map tool that lands plays a coloured shockwave on the map (`TOOL_COLORS`).

## Timeline

The panel lists the latest eight interventions (`world.divineLog`, kept to 40 by `recordDivineEvent`); clicking one moves the camera to the nation involved.

## Wide brush

With **Wide brush** checked, a map tool also applies to every district bordering the clicked one.

## Painted weather and monsters

- **Paint drought / rain / blizzard** (`src/sim/district-weather.ts`): paints weather on a district for 365 days. Harvest of that district is multiplied by 0.4 / 1.25 / 0.55 (`getDistrictWeatherFactor`, used by the food supply). Painted districts show a translucent disc on the map. Marching units cross a district at 0.8× (rain) or 0.5× (blizzard) speed (`getMovementWeatherFactor`, applied by the land movement pass).
- **Spawn monster** (`src/sim/creatures.ts`): places a monster in a district. Once a year every monster kills 5% of the district's people, may roam to a neighboring land district (50%), and may be slain by heroes of the afflicted nation (15% + 4% per year of its life). At most six exist at once. When natural events are enabled, a monster also appears by itself with a 3% yearly chance. Monsters are chronicled as `monster` entries and drawn as purple diamonds.

```mermaid
flowchart LR
  Tool[monster tool] --> Spawn[spawnMonster]
  Nature[3% yearly] --> Spawn
  Spawn --> State[world.creatures]
  Yearly[updateCreatures once a year] --> Raid[raid district population]
  Yearly --> Roam[roam to a neighbor]
  Yearly --> Slain[slain by heroes]
```
