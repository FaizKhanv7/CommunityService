/** What the app looks for, why it matters, and how to fix it. */

export const KINDS = ['mulch', 'needles', 'firewood', 'shrub', 'fence', 'leaves', 'deck', 'furniture', 'bins', 'tree', 'vent', 'pots'] as const
export type Kind = (typeof KINDS)[number]

export interface KindInfo {
  /** Text on the flag. */
  flag: string
  /** Heading when the flag is selected. */
  title: string
  why: string
  fix: string
  how: string
  time: string
  /** Checkbox label in the replay, once the fix is done. */
  done: string
  /** "The mulch" as in "The mulch caught first". */
  noun: string
  /** Chance that an ember touching it stays put. Our estimate. */
  holds: number
  /** Chance that an ember which stays put starts a fire. Our estimate. */
  lights: number
}

/**
 * `holds` and `lights` are estimates: they rank fine dry fuels above solid wood and green plants,
 * which is the order fire agencies use, but the numbers themselves are not measurements.
 */
export const HAZARDS: Record<Kind, KindInfo> = {
  mulch: {
    flag: 'Bark mulch', title: 'Bark mulch against the wall', noun: 'The mulch',
    why: 'Embers settle in the bark and smolder right against the house.',
    fix: 'Swap the bark mulch for gravel', how: 'From the wall out to the pink line', time: 'A weekend', done: 'Gravel, no mulch', holds: 0.85, lights: 0.3,
  },
  needles: {
    flag: 'Pine needles', title: 'Dry needles in the gutter', noun: 'The gutter',
    why: 'Needles in a gutter light easily and burn along the edge of the roof.',
    fix: 'Clear the needles off the roof', how: 'Roof and gutter, then again each fall', time: 'An afternoon', done: 'Gutter cleared', holds: 0.85, lights: 0.35,
  },
  firewood: {
    flag: 'Firewood', title: 'Firewood beside the wall', noun: 'The firewood',
    why: 'Embers lodge between the logs, and a burning stack stays hot for hours.',
    fix: 'Move the firewood', how: 'At least 30 feet from the house', time: 'An hour', done: 'Firewood moved', holds: 0.55, lights: 0.14,
  },
  shrub: {
    flag: 'Shrubs', title: 'Shrubs against the wall', noun: 'The shrubs',
    why: 'A burning shrub puts flames on the wall and can break the window above it.',
    fix: 'Dig out the shrubs by the wall', how: 'Replant them past the pink line', time: 'An afternoon', done: 'Shrubs moved', holds: 0.5, lights: 0.07,
  },
  fence: {
    flag: 'Fence', title: 'A wood fence that meets the wall', noun: 'The fence',
    why: 'A wood fence works like a fuse and carries fire straight to the house.',
    fix: 'Replace the fence panel at the wall', how: 'Metal for the last five feet', time: 'A weekend', done: 'Metal fence panel', holds: 0.2, lights: 0.08,
  },
  leaves: {
    flag: 'Dry leaves', title: 'Dry leaves and grass by the wall', noun: 'The dry leaves',
    why: 'Wind drops leaves and embers in the same corners, so they light quickly.',
    fix: 'Rake up the dry leaves', how: 'Everything between the wall and the pink line', time: 'An hour', done: 'Leaves raked', holds: 0.8, lights: 0.35,
  },
  deck: {
    flag: 'Wood deck', title: 'A wood deck on the house', noun: 'The deck',
    why: 'Embers catch in the gaps between boards and in anything stored below.',
    fix: 'Clear under the deck and screen it', how: 'Metal mesh, 1/8 inch or finer', time: 'A weekend', done: 'Deck screened', holds: 0.4, lights: 0.12,
  },
  furniture: {
    flag: 'Furniture', title: 'Outdoor furniture by the wall', noun: 'The furniture',
    why: 'Cushions and doormats catch embers and burn against the wall.',
    fix: 'Bring the furniture inside', how: 'Cushions and mats too, whenever bad weather is forecast', time: 'Ten minutes', done: 'Furniture inside', holds: 0.6, lights: 0.2,
  },
  bins: {
    flag: 'Bins', title: 'Bins and boxes by the wall', noun: 'The bins',
    why: 'Plastic and cardboard burn hot and give off thick smoke next to the house.',
    fix: 'Move the bins away from the house', how: 'Past the pink line, strapped to a post', time: 'Ten minutes', done: 'Bins moved', holds: 0.35, lights: 0.12,
  },
  tree: {
    flag: 'Branches', title: 'Branches over the house', noun: 'The branches',
    why: 'Branches drop dry needles on the roof and can carry flames to it.',
    fix: 'Cut back the branches', how: 'Ten feet clear of the roof and chimney', time: 'Hire someone', done: 'Branches cut', holds: 0.3, lights: 0.05,
  },
  vent: {
    flag: 'Open vent', title: 'A vent embers can enter', noun: 'The vent',
    why: 'Wind pushes embers through wide mesh and into the attic or crawl space.',
    fix: 'Cover the vent with fine metal mesh', how: '1/8 inch or finer', time: 'An hour', done: 'Vent screened', holds: 0.9, lights: 0.2,
  },
  pots: {
    flag: 'Pots', title: 'Pots beside the door', noun: 'The pots',
    why: 'Dried-out plants catch embers, and plastic pots melt and burn.',
    fix: 'Move the pots away from the door', how: 'Group the heavy ones low down, past the pink line', time: 'Ten minutes', done: 'Pots moved', holds: 0.4, lights: 0.07,
  },
}

/** A box or point in photo space: 0 to 1 across, 0 to 1 down. */
export type Box = [number, number, number, number]

export interface Hazard {
  id: string
  kind: Kind
  box: Box
  /** Where the flag's wire meets the photo. */
  pin: [number, number]
  /** Who flagged it. */
  from: 'groq' | 'you' | 'example'
  /** The second model's opinion, once it has one. */
  check: 'agrees' | 'unsure' | 'waiting' | 'none'
  /** Overrides for the example house, where we know more than the kind. */
  flag?: string
}
