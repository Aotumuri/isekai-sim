// Declares the chronicle headline kinds of the commerce systems and renders their English text from display names.

/** Chronicle kinds produced by the commerce systems. */
export const COMMERCE_HEADLINE_KINDS = ["price-surge", "mercenary-bandits", "price-crash", "hub-rose", "hub-faded", "hub-captured", "toll-hike", "blockade-began", "blockade-lifted", "trade-embargo", "economic-boom", "depression", "world-depression", "world-boom", "guild-founded", "guild-moved", "guild-dissolved", "guild-loan", "guild-default", "guild-lobby", "mercenary-founded", "mercenary-hired", "mercenary-defected", "mercenary-plunder", "mercenary-destroyed", "shipment-raided", "customs-union", "customs-union-ended", "state-bankruptcy", "war-loan", "loan-default", "trade-fair"] as const;

/** Commerce headline kinds that deserve a toast banner. */
export const COMMERCE_MAJOR_KINDS: readonly string[] = ["hub-rose", "blockade-began", "world-depression", "world-boom", "mercenary-defected"];

const cap = (word: string): string => word.charAt(0).toUpperCase() + word.slice(1);

const TEMPLATES: Readonly<Record<(typeof COMMERCE_HEADLINE_KINDS)[number], (n: readonly string[]) => string>> = {
  "price-surge": (n) => `${cap(n[0]!)} prices surged to ${n[1]}x their usual level.`,
  "price-crash": (n) => `${cap(n[0]!)} prices crashed to ${n[1]}x their usual level.`,
  "hub-rose": (n) => `${n[1]} in ${n[0]} has risen as a great trade hub.`,
  "hub-faded": (n) => `Trade has dried up at ${n[1]} in ${n[0]}; it is no longer a hub.`,
  "hub-captured": (n) => `${n[0]} seized the trade hub of ${n[2]} from ${n[1]}.`,
  "toll-hike": (n) => `${n[0]} raised the tolls at ${n[1]} to ${n[2]}%, and foreign merchants grumble.`,
  "blockade-began": (n) => `The fleet of ${n[0]} blockaded ${n[2]}, the trade hub of ${n[1]}.`,
  "blockade-lifted": (n) => `The blockade of ${n[2]} was lifted.`,
  "trade-embargo": (n) => `${n[0]} embargoed ${n[1]} over tolls and blockades.`,
  "economic-boom": (n) => `${n[0]} is enjoying an economic boom.`,
  depression: (n) => `${n[0]} has fallen into a depression.`,
  "world-depression": (n) => `Year ${n[0]}: a great depression grips the world as trade collapses.`,
  "world-boom": (n) => `Year ${n[0]}: a world-wide boom lifts every trading nation.`,
  "guild-founded": (n) => `Merchants of ${n[1]} in ${n[0]} founded a guild.`,
  "guild-moved": (n) => `The merchants' guild moved to ${n[1]} in ${n[0]}.`,
  "guild-dissolved": (n) => `The merchants' guild of ${n[1]} dissolved with its hub.`,
  "guild-loan": (n) => `The guild of ${n[1]} lent ${n[2]} to ${n[0]} for its war.`,
  "guild-default": (n) => `${n[0]} defaulted on its debt to the guild of ${n[1]}.`,
  "guild-lobby": (n) => `The guild of ${n[1]} won a tax cut to ${n[2]}% in ${n[0]}.`,
  "mercenary-founded": (n) => `A free company, the ${n[0]} Company, formed from disbanded soldiers.`,
  "mercenary-hired": (n) => `${n[0]} hired the ${n[2]} Company against ${n[1]}.`,
  "mercenary-defected": (n) => `The ${n[2]} Company, unpaid by ${n[1]}, switched sides to ${n[0]}.`,
  "mercenary-plunder": (n) => `The unpaid ${n[1]} Company plundered the lands of ${n[0]} and left.`,
  "mercenary-bandits": (n) => `The idle ${n[1]} Company turned bandit and plundered the lands of ${n[0]}.`,
  "customs-union": (n) => `${n[0]} and ${n[1]} formed a customs union and trade toll-free.`,
  "customs-union-ended": (n) => `The customs union of ${n[0]} and ${n[1]} collapsed.`,
  "state-bankruptcy": (n) => `${n[0]} went bankrupt; unpaid soldiers desert and unrest spreads.`,
  "war-loan": (n) => `${n[0]} lent ${n[2]} to ${n[1]} for its war.`,
  "loan-default": (n) => `${n[0]} defaulted on its loan from ${n[1]}.`,
  "trade-fair": (n) => `${n[1]} in ${n[0]} hosted a great trade fair.`,
  "shipment-raided": (n) => `Raiders plundered a ${n[2]} shipment bound from ${n[0]} to ${n[1]}.`,
  "mercenary-destroyed": (n) => `The ${n[1]} Company was destroyed fighting for ${n[0]}.`,
};

/**
 * Tells whether a chronicle kind belongs to the commerce systems.
 *
 * @param kind Kind to test.
 * @returns True for a commerce headline kind.
 */
export function isCommerceHeadlineKind(kind: string): kind is (typeof COMMERCE_HEADLINE_KINDS)[number] {
  return (COMMERCE_HEADLINE_KINDS as readonly string[]).includes(kind);
}

/**
 * Renders a commerce headline in English.
 *
 * @param kind Commerce headline kind.
 * @param names Display names in headline order: nations first, then hubs, companies and figures.
 * @returns The English headline text.
 */
export function formatCommerceHeadline(kind: (typeof COMMERCE_HEADLINE_KINDS)[number], names: readonly string[]): string {
  return TEMPLATES[kind](names);
}
