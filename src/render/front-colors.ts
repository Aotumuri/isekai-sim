// Supplies the colour that ties one enemy's front line on the map to its row in the possession deck.

/** Distinct, bright colours (hex) assigned to the player's fronts in war order. */
const FRONT_PALETTE: readonly number[] = [0xff5e5e, 0xffb347, 0xf5e642, 0xff6fd8, 0xb28dff, 0x6fe3c1];

/**
 * Returns the colour of the front at a position in the player's enemy list.
 *
 * @param index Position of the enemy in the list of the player's wars.
 * @returns The colour as a 0xRRGGBB number.
 */
export function getFrontColor(index: number): number {
  return FRONT_PALETTE[index % FRONT_PALETTE.length]!;
}

/**
 * Formats a front colour as a CSS hex string.
 *
 * @param index Position of the enemy in the list of the player's wars.
 * @returns The colour as `#rrggbb`.
 */
export function getFrontCssColor(index: number): string {
  return `#${getFrontColor(index).toString(16).padStart(6, "0")}`;
}
