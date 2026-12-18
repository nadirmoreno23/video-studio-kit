// PAINTED SETS · depth bands, metres from the lens along the view: every shot dresses all three
// (foreground cut by the frame edge, the action in the middle, the set behind). Pure data: checks.ts reads it in node.
export const DEPTH = { fg: [0.3, 1.6], mid: [1.6, 5], bg: [5, 60] } as const;
