import { getPlayerNation } from "../sim/player-nation";
import { getFrontEnemies, getPlayerFront } from "../sim/player-fronts";
import { getFrontColor } from "./front-colors";
import { createAgricultureOverlay } from "./agriculture-overlay";
import { getPopulationMapStyle, isPopulationMode } from "./population-map";
import { Container, Graphics, Text, TextStyle, Rectangle, WRAP_MODES } from "pixi.js";
import type { WorldState } from "../sim/world-state";
import type { MesoRegionId } from "../worldgen/meso-region";
import type { MicroRegion } from "../worldgen/micro-region";
import type { NationId } from "../worldgen/nation";
import { getNationName } from "../sim/nation-identity";
import { getNationFaction } from "../sim/factions";
import { isFederation } from "../sim/federations";
import { getMesoById } from "../sim/world-cache";
import { getWarBlocs, type WarBlocs } from "../sim/war-blocs";
import { getSubjectOverlord } from "../sim/subject-governments";
import { clearLayer } from "./clear-layer";
import { findSharedSegments, type Segment } from "./meso-border-geometry";
import { getNationColor } from "./nation-color";
import { CLAIM_COLORS, getClaimColor, getMapClaims } from "./claim-map-data";
import { tr } from "../app/i18n";
import { getGovernmentForm } from "../sim/government-forms";
import { getMapView } from "./map-view-state";
import { classifyPoliticalBoundary, getNationLabelAnchors, getPoliticalFill, getPlayerOccupations, SUBJECT_MAP_MARKER } from "./political-map-data";
import type { Renderer } from "./renderer";

const GOVERNMENT_LABEL_KEYS = { kingdom: "poFormKingdom", empire: "poFormEmpire", republic: "poFormRepublic", theocracy: "poFormTheocracy", federation: "poFormFederation" } as const;

/** Localized form of government shown under a nation's name in the government map mode. */
function governmentLabel(world: WorldState, nationId: NationId): string {
  const nation = world.nations.find((item) => item.id === nationId);
  return nation ? tr(GOVERNMENT_LABEL_KEYS[getGovernmentForm(world, nation)]) : "";
}

export function attachPlayerMap(renderer: Renderer, world: WorldState): { update: () => void } {
  const layer = renderer.worldLayers.layers.PlayerMap;
  const fills = new Map<NationId, Graphics>(), borders = new Map<NationId, Graphics>();
  const outlines = new Map<NationId, Segment[]>();
  /** Shared border segments of every neighbouring nation pair, keyed "a|b" in id order. */
  const pairBorders = new Map<string, Segment[]>();
  let federalBorders = new Graphics();
  let federalKey = "";
  const labelPriority = new Map<Text, number>();
  const labels = new Container(), selection = new Graphics(), parcelSelection = new Graphics();
  const districtOutlines = new Map<MesoRegionId, Segment[]>();
  let geometryKey = "", colorKey = "", labelKey = "", lastZoom = -1, occupationKey = "";
  let blocTick = -1, blocKey = "", blocs: WarBlocs | null = null;
  let claimKey = "", claimLayer = new Container(), demandOutline = new Graphics();
  const claimEntries = new Map<MesoRegionId, Graphics>();
  let agriculture: Graphics | undefined;
  let populationLayer = new Container(), populationKey = "";
  const populationEntries = new Map<MesoRegionId, Graphics>();
  const populationDots = new Map<MesoRegionId, Graphics>();
  let occupationLayer = new Container();
  const occupationEntries = new Map<MesoRegionId, Graphics>();
  const microByMeso = new Map<MesoRegionId, MicroRegion[]>();
  const hatchTile = new Graphics();
  hatchTile.lineStyle(3, 0xffffff, 1);
  for (const x of [-16, 0, 16]) { hatchTile.moveTo(x, 0); hatchTile.lineTo(x + 16, 16); }
  const hatchTexture = renderer.app.renderer.generateTexture(hatchTile, { region: new Rectangle(0, 0, 16, 16), resolution: 1 });
  hatchTexture.baseTexture.wrapMode = WRAP_MODES.REPEAT;
  hatchTile.destroy();
  const dotTile = new Graphics();
  dotTile.beginFill(0xffffff);
  dotTile.drawCircle(4, 4, 2.6);
  dotTile.drawCircle(12, 12, 2.6);
  dotTile.endFill();
  const dotTexture = renderer.app.renderer.generateTexture(dotTile, { region: new Rectangle(0, 0, 16, 16), resolution: 1 });
  dotTexture.baseTexture.wrapMode = WRAP_MODES.REPEAT;
  dotTile.destroy();
  const polygons = (graphics: Graphics, polygon: { x: number; y: number }[]) => {
    if (!polygon.length) return;
    graphics.moveTo(polygon[0]!.x, polygon[0]!.y);
    for (const point of polygon.slice(1)) graphics.lineTo(point.x, point.y);
    graphics.closePath();
  };
  const stroke = (graphics: Graphics, segments: readonly Segment[]) => {
    for (const segment of segments) { graphics.moveTo(segment.a.x, segment.a.y); graphics.lineTo(segment.b.x, segment.b.y); }
  };
  // Member states of one federation keep their own borders, drawn as a lighter federal line between them.
  const drawFederalBorders = () => {
    federalBorders.clear();
    federalBorders.lineStyle(2.6, 0xf3d98b, 0.95);
    for (const [key, segments] of pairBorders) {
      const [a, b] = key.split("|") as [NationId, NationId];
      const faction = getNationFaction(world, a);
      if (faction && isFederation(faction) && faction === getNationFaction(world, b)) stroke(federalBorders, segments);
    }
  };
  const rebuild = () => {
    if (agriculture?.parent === layer) layer.removeChild(agriculture);
    clearLayer(layer); fills.clear(); borders.clear(); outlines.clear(); pairBorders.clear(); federalKey = ""; occupationEntries.clear(); microByMeso.clear(); districtOutlines.clear();
    populationLayer = new Container(); populationKey = ""; populationEntries.clear(); populationDots.clear();
    occupationLayer = new Container(); occupationKey = "";
    claimLayer = new Container(); demandOutline = new Graphics(); claimEntries.clear(); claimKey = "";
    // clearLayer destroys children; replace the two reusable overlay containers below.
    const provinces = new Graphics(), districts = new Graphics(), ocean = new Graphics();
    const ridgeFills = [0x153348, 0x193950, 0x1d3f57, 0x24475e].map((color) => {
      const graphics = new Graphics();
      graphics.beginFill(color, 0.94);
      return graphics;
    });
    const ownerByMeso = new Map(world.macroRegions.flatMap((macro) => macro.mesoRegionIds.map((id) => [id, macro.nationId] as const)));
    const provinceByMeso = new Map(world.macroRegions.flatMap((macro) => macro.mesoRegionIds.map((id) => [id, macro.id] as const)));
    const microById = new Map(world.microRegions.map((region) => [region.id, region]));
    ocean.beginFill(0x132f46, 0.94);
    provinces.lineStyle(0.8, 0xe5f1f6, 0.2); districts.lineStyle(0.7, 0x142536, 0.32);
    for (const nation of world.nations) {
      const fill = new Graphics(); fill.beginFill(0xffffff, 0.62); fills.set(nation.id, fill);
      const border = new Graphics(); border.lineStyle(2.2, 0xffffff, 1); border.tint = getNationColor(nation.id, world); borders.set(nation.id, border);
    }
    for (const region of world.microRegions) {
      if (region.mesoRegionId) {
        const list = microByMeso.get(region.mesoRegionId) ?? [];
        list.push(region); microByMeso.set(region.mesoRegionId, list);
      }
      const owner = region.mesoRegionId ? ownerByMeso.get(region.mesoRegionId) : undefined;
      const fill = owner ? fills.get(owner) : undefined;
      const ridgeFill = region.isSea && region.seaRidge
        ? ridgeFills[Math.min(ridgeFills.length - 1, Math.floor(region.seaRidge * ridgeFills.length))]
        : undefined;
      polygons(fill ?? ridgeFill ?? ocean, region.polygon);
      for (const neighborId of region.neighbors) {
        if (region.id >= neighborId) continue;
        const neighbor = microById.get(neighborId); if (!neighbor) continue;
        const otherOwner = neighbor.mesoRegionId ? ownerByMeso.get(neighbor.mesoRegionId) : undefined;
        const kind = classifyPoliticalBoundary(owner, region.mesoRegionId ? provinceByMeso.get(region.mesoRegionId) : undefined,
          otherOwner, neighbor.mesoRegionId ? provinceByMeso.get(neighbor.mesoRegionId) : undefined);
        if (kind === "none" && !(owner && otherOwner && region.mesoRegionId !== neighbor.mesoRegionId)) continue;
        const segments = findSharedSegments(region, neighbor);
        if (region.mesoRegionId !== neighbor.mesoRegionId) for (const id of [region.mesoRegionId, neighbor.mesoRegionId]) if (id) {
          const list = districtOutlines.get(id) ?? []; list.push(...segments); districtOutlines.set(id, list);
        }
        if (kind === "national") {
          for (const id of [owner, otherOwner]) if (id) { const list = outlines.get(id) ?? []; list.push(...segments); outlines.set(id, list); }
          if (owner && otherOwner) { const key = owner < otherOwner ? `${owner}|${otherOwner}` : `${otherOwner}|${owner}`; const list = pairBorders.get(key) ?? []; list.push(...segments); pairBorders.set(key, list); }
          if (owner) stroke(borders.get(owner)!, segments); if (otherOwner) stroke(borders.get(otherOwner)!, segments); }
        else if (kind === "province") stroke(provinces, segments);
        else stroke(districts, segments);
      }
    }
    ocean.endFill(); layer.addChild(ocean);
    for (const fill of ridgeFills) { fill.endFill(); layer.addChild(fill); }
    for (const fill of fills.values()) { fill.endFill(); layer.addChild(fill); }
    layer.addChild(populationLayer, claimLayer, occupationLayer);
    if (agriculture) layer.addChildAt(agriculture, layer.getChildIndex(claimLayer));
    provinces.name = "PlayerProvinces"; districts.name = "PlayerDistricts";
    layer.addChild(provinces, districts);
    for (const border of borders.values()) layer.addChild(border);
    federalBorders = new Graphics(); layer.addChild(federalBorders);
    layer.addChild(demandOutline);
    // Labels live in a separate layer so geometry rebuilds cannot destroy them.
    colorKey = ""; labelKey = "";
  };
  renderer.worldLayers.layers.NationLabels.addChild(labels, selection, parcelSelection);
  const update = () => {
    const view = getMapView(world), debug = view.mode === "debug";
    layer.visible = !debug && view.mode !== "terrain"; renderer.worldLayers.layers.NationLabels.visible = true; labels.visible = !debug && view.labels;
    renderer.worldLayers.layers.NationFill.visible = debug;
    renderer.worldLayers.layers.MesoBorder.visible = debug;
    renderer.worldLayers.layers.TerritoryEffects.visible = debug;
    const nextGeometry = `${world.mapVersion}:${world.territoryVersion}`;
    if (nextGeometry !== geometryKey) { geometryKey = nextGeometry; rebuild(); }
    if (view.farmland && !agriculture) {
      agriculture = createAgricultureOverlay(world);
      layer.addChildAt(agriculture, layer.getChildIndex(claimLayer));
    }
    if (agriculture) agriculture.visible = !!view.farmland;
    const populationMode = isPopulationMode(view.mode) ? view.mode : null;
    populationLayer.visible = populationMode !== null;
    if (populationMode) {
      const key = `${populationMode}:${world.populationRevision ?? 0}`;
      if (key !== populationKey) {
        populationKey = key;
        for (const [id, microRegions] of microByMeso) {
          const style = getPopulationMapStyle(world, id, populationMode);
          if (!style) continue;
          let graphic = populationEntries.get(id);
          if (!graphic) {
            graphic = new Graphics(); graphic.beginFill(0xffffff);
            for (const micro of microRegions) polygons(graphic, micro.polygon);
            graphic.endFill(); populationEntries.set(id, graphic); populationLayer.addChild(graphic);
          }
          graphic.tint = style.color; graphic.alpha = style.alpha;
          let dots = populationDots.get(id);
          if (!dots && style.secondaryColor !== undefined) {
            dots = new Graphics(); dots.beginTextureFill({ texture: dotTexture });
            for (const micro of microRegions) polygons(dots, micro.polygon);
            dots.endFill(); populationDots.set(id, dots); populationLayer.addChild(dots);
          }
          if (dots) {
            dots.visible = style.secondaryColor !== undefined;
            dots.tint = style.secondaryColor ?? 0xffffff;
          }
        }
      }
    }
    claimLayer.visible = demandOutline.visible = view.mode === "claims";
    if (view.mode === "claims" && view.selectedNationId) {
      const nextClaims = `${geometryKey}:${view.revision}:${world.territorialClaims?.version}:${world.time.slowTick}:${JSON.stringify([...(world.diplomacy?.relations.values() ?? [])].filter((r) => r.crisis?.aggressorId === view.selectedNationId).map((r) => r.crisis))}`;
      if (nextClaims !== claimKey) {
        const claims = getMapClaims(world, view.selectedNationId);
        claimKey = nextClaims; demandOutline.clear(); demandOutline.lineStyle(3, CLAIM_COLORS.demand, 1);
        const live = new Set(claims.map((entry) => entry.regionId));
        for (const [id, graphics] of claimEntries) if (!live.has(id)) {
          claimLayer.removeChild(graphics); graphics.destroy(); claimEntries.delete(id);
        }
        for (const entry of claims) {
          let graphics = claimEntries.get(entry.regionId);
          if (!graphics) {
            graphics = new Graphics(); graphics.beginFill(0xffffff, 0.92);
            for (const micro of microByMeso.get(entry.regionId) ?? []) polygons(graphics, micro.polygon);
            graphics.endFill(); claimEntries.set(entry.regionId, graphics); claimLayer.addChild(graphics);
          }
          graphics.tint = getClaimColor(entry.strength);
          if (entry.demanded) stroke(demandOutline, districtOutlines.get(entry.regionId) ?? []);
        }
      }
    }
    occupationLayer.visible = view.occupations;
    const subjectRevision = world.militaryAccess?.version ?? 0;
    const nextOccupations = `${geometryKey}:${world.occupation.version}:${view.revision}:${view.mode === "diplomacy" ? world.time.slowTick : 0}:${world.factions?.version ?? 0}:${subjectRevision}`;
    if (view.occupations && nextOccupations !== occupationKey) {
      occupationKey = nextOccupations;
      const current = getPlayerOccupations(world), live = new Set(current.map((entry) => entry.regionId));
      for (const [id, graphics] of occupationEntries) if (!live.has(id)) {
        occupationLayer.removeChild(graphics); graphics.destroy(); occupationEntries.delete(id);
      }
      for (const entry of current) {
        let graphics = occupationEntries.get(entry.regionId);
        if (!graphics) {
          graphics = new Graphics();
          graphics.beginFill(0xffffff, 0.4);
          for (const micro of microByMeso.get(entry.regionId) ?? []) polygons(graphics, micro.polygon);
          graphics.endFill();
          graphics.beginTextureFill({ texture: hatchTexture, color: 0xffffff, alpha: 0.95 });
          for (const micro of microByMeso.get(entry.regionId) ?? []) polygons(graphics, micro.polygon);
          graphics.endFill(); occupationEntries.set(entry.regionId, graphics); occupationLayer.addChild(graphics);
        }
        graphics.tint = getPoliticalFill(world, entry.occupierId);
      }
    }
    (layer.getChildByName("PlayerProvinces") as Graphics).visible = view.provinceBorders;
    (layer.getChildByName("PlayerDistricts") as Graphics).visible = view.districtBorders;
    const nextFederal = `${nextGeometry}:${world.factions?.version ?? 0}`;
    if (nextFederal !== federalKey) { federalKey = nextFederal; drawFederalBorders(); }
    const nextColors = `${nextGeometry}:${view.revision}:${world.time.slowTick}:${world.factions?.version ?? 0}:${subjectRevision}`;
    if (nextColors !== colorKey) {
      colorKey = nextColors;
      for (const [id, fill] of fills) { fill.tint = getPoliticalFill(world, id); fill.alpha = id === view.selectedNationId ? 1 : 0.92; }
    }
    if (world.time.fastTick !== blocTick) {
      blocTick = world.time.fastTick;
      blocs = getWarBlocs(world);
      blocKey = blocs ? blocs.blocs.map((bloc) => bloc.memberIds.join(",")).join("|") : "";
    }
    const player = getPlayerNation(world);
    const frontKey = player ? `${world.occupation.version}:${getFrontEnemies(world, player).map((enemy) => `${enemy}${getPlayerFront(player, enemy).stance}`).join(",")}:${(player.lines ?? []).map((line) => `${line.id}.${line.share}.${line.districts.length}`).join(",")}:${tr("pcFrontDefend")}` : "";
    const nextLabels = `${nextGeometry}:${view.revision}:${world.factions?.version ?? 0}:${subjectRevision}:${blocKey}:${frontKey}`;
    const labelsChanged = nextLabels !== labelKey;
    if (labelsChanged) {
      labelKey = nextLabels; clearLayer(labels); selection.clear(); parcelSelection.clear();
      const preview = new Set(view.territoryPreviewIds ?? []);
      parcelSelection.beginFill(0xffd35c, 0.38);
      for (const id of preview) for (const micro of microByMeso.get(id) ?? []) polygons(parcelSelection, micro.polygon);
      parcelSelection.endFill(); parcelSelection.lineStyle(2.4, 0xffdb73, 1);
      for (const id of preview) stroke(parcelSelection, districtOutlines.get(id) ?? []);
      // The two blocs of a world war are ringed in opposing colours.
      if (blocs) blocs.blocs.forEach((bloc, side) => {
        selection.lineStyle(2.8, side === 0 ? 0xe0645a : 0x5aa3e0, 0.9);
        for (const id of bloc.memberIds) stroke(selection, outlines.get(id) ?? []);
      });
      if (view.selectedNationId) { selection.lineStyle(3.2, 0xfff5cf, 0.95); stroke(selection, outlines.get(view.selectedNationId) ?? []); }
      if (view.targetNationId && getPlayerNation(world)) {
        selection.lineStyle(3.2, 0x83d8ff, 0.95);
        stroke(selection, outlines.get(view.targetNationId) ?? []);
      }
      // The possessed nation's own front lines: one colour and one label per enemy, matching the deck's front rows.
      if (player) getFrontEnemies(world, player).forEach((enemy, index) => {
        const segments = pairBorders.get(player.nationId < enemy ? `${player.nationId}|${enemy}` : `${enemy}|${player.nationId}`) ?? [];
        if (!segments.length) return;
        const color = getFrontColor(index);
        selection.lineStyle(12, 0x0b1626, 0.7); stroke(selection, segments);
        selection.lineStyle(7, color, 1); stroke(selection, segments);
        const mids = segments.map((segment) => ({ x: (segment.a.x + segment.b.x) / 2, y: (segment.a.y + segment.b.y) / 2 }));
        const mean = { x: mids.reduce((sum, p) => sum + p.x, 0) / mids.length, y: mids.reduce((sum, p) => sum + p.y, 0) / mids.length };
        const anchor = mids.reduce((best, p) => (Math.hypot(p.x - mean.x, p.y - mean.y) < Math.hypot(best.x - mean.x, best.y - mean.y) ? p : best));
        const stance = tr(getPlayerFront(player, enemy).stance === "offensive" ? "pcFrontOffensive" : "pcFrontDefend");
        const tag = new Text(`${getNationName(world, enemy, "short")} · ${stance}`, new TextStyle({ fontFamily: "Georgia, serif", fontSize: 12, fontWeight: "700", fill: 0xffffff, align: "center", stroke: color, strokeThickness: 4 }));
        tag.anchor.set(0.5); tag.position.set(anchor.x, anchor.y); tag.resolution = 2; tag.eventMode = "none";
        labels.addChild(tag); labelPriority.set(tag, 1e7);
      });
      // Front lines the player drew: a chain through the district centres, labelled with its number and share.
      for (const line of player?.lines ?? []) {
        const points = line.districts.flatMap((id) => { const center = getMesoById(world).get(id)?.center; return center ? [center] : []; });
        if (points.length < 1) continue;
        selection.lineStyle(11, 0x0b1626, 0.75); points.forEach((p, i) => (i ? selection.lineTo(p.x, p.y) : selection.moveTo(p.x, p.y)));
        selection.lineStyle(6, 0x59d6ff, 1); points.forEach((p, i) => (i ? selection.lineTo(p.x, p.y) : selection.moveTo(p.x, p.y)));
        selection.lineStyle(0).beginFill(0x59d6ff, 1); for (const p of points) selection.drawCircle(p.x, p.y, 5); selection.endFill();
        const mid = points[Math.floor(points.length / 2)]!;
        const tag = new Text(`${tr("pcLineName", line.id)} · ${Math.round(line.share * 100)}%`, new TextStyle({ fontFamily: "Georgia, serif", fontSize: 12, fontWeight: "700", fill: 0xffffff, align: "center", stroke: 0x1d6f93, strokeThickness: 4 }));
        tag.anchor.set(0.5, 1.4); tag.position.set(mid.x, mid.y); tag.resolution = 2; tag.eventMode = "none";
        labels.addChild(tag); labelPriority.set(tag, 1e7);
      }
      for (const anchor of getNationLabelAnchors(world)) {
        const faction = getNationFaction(world, anchor.nationId);
        const subject = getSubjectOverlord(world, anchor.nationId);
        const name = getNationName(world, anchor.nationId, "short");
        const text = (subject ? `${SUBJECT_MAP_MARKER} ${name}` : name) + (view.mode === "factions" ? `\n${faction?.name ?? "Non-aligned"}` : view.mode === "government" ? `\n${governmentLabel(world, anchor.nationId)}` : "");
        const label = new Text(text, new TextStyle({ fontFamily: "Georgia, serif", fontSize: anchor.primary ? Math.min(22, 13 + Math.sqrt(anchor.regionCount) * 0.8) : 12,
          fontWeight: "600", fill: 0xf4f5ee, align: "center", stroke: 0x132237, strokeThickness: 3, letterSpacing: 0.7, dropShadow: true, dropShadowAlpha: 0.35, dropShadowDistance: 1 }));
        label.anchor.set(0.5);
        const halfWidth = label.width / 2 + 8, halfHeight = label.height / 2 + 8;
        label.position.set(Math.max(halfWidth, Math.min(world.width - halfWidth, anchor.x)), Math.max(halfHeight, Math.min(world.height - halfHeight, anchor.y)));
        label.resolution = 2;
        label.eventMode = "none"; label.alpha = anchor.nationId === view.selectedNationId ? 1 : 0.92;
        labels.addChild(label);
        labelPriority.set(label, (anchor.nationId === view.selectedNationId ? 1e6 : 0) + (anchor.primary ? 1000 : 0) + anchor.regionCount);
      }
      // Each federation marks the capital city of its president's nation.
      const mesoById = getMesoById(world);
      for (const federation of world.factions?.factions ?? []) {
        if (!isFederation(federation)) continue;
        const capital = world.nations.find((nation) => nation.id === federation.leaderId);
        const center = capital && mesoById.get(capital.capitalMesoId)?.center;
        if (!center) continue;
        const marker = new Text(tr("mapFederalCapital"), new TextStyle({ fontFamily: "Georgia, serif", fontSize: 11, fontWeight: "600", fill: 0xf3d98b,
          align: "center", stroke: 0x132237, strokeThickness: 3, letterSpacing: 0.5 }));
        marker.anchor.set(0.5, 0);
        marker.position.set(center.x, center.y + 8);
        marker.resolution = 2; marker.eventMode = "none";
        labels.addChild(marker);
        labelPriority.set(marker, 5000);
      }
    }
    const zoom = renderer.worldContainer.scale.x;
    if (zoom !== lastZoom || labelsChanged) {
      lastZoom = zoom;
      for (const label of labels.children) label.scale.set(Math.max(0.6, Math.min(1.4, 1 / zoom)));
      hideOverlappingLabels(labels.children as Text[], labelPriority);
    }
  };
  return { update };
}

/**
 * Hides lower-priority nation labels whose boxes collide with a higher-priority label, so names never pile up.
 *
 * @param labels Labels already positioned and scaled for the current zoom.
 * @param priority Ranking per label; larger wins a collision.
 */
export function hideOverlappingLabels(labels: readonly Text[], priority: ReadonlyMap<Text, number>): void {
  const placed: Text[] = [];
  for (const label of [...labels].sort((a, b) => (priority.get(b) ?? 0) - (priority.get(a) ?? 0))) {
    const collides = placed.some((other) => Math.abs(label.x - other.x) < (label.width + other.width) / 2 + 4 &&
      Math.abs(label.y - other.y) < (label.height + other.height) / 2 + 2);
    label.visible = !collides;
    if (!collides) placed.push(label);
  }
}
