// Expansion index (`ex`) as used by Teamcraft's patch data: 0 = A Realm Reborn.
// Teamcraft's own patch names are inconsistent for recent expansions, so the
// display names live here. An `ex` past the end of this list (a new
// expansion) still works; it just shows as "Expansion N".
export const EXPANSION_NAMES = [
  'A Realm Reborn',
  'Heavensward',
  'Stormblood',
  'Shadowbringers',
  'Endwalker',
  'Dawntrail',
];

export function expansionName(ex: number): string {
  return EXPANSION_NAMES[ex] ?? `Expansion ${ex + 1}`;
}
