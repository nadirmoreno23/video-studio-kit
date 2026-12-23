// PAINTED SETS · depth bands, metres from the lens along the view. Every shot shows the action (a character or a middle prop)
// and the set behind. The foreground stays EMPTY except in a few wide shots: near props hid the character and the problem.
// Pure data: checks.ts reads it in node.
export const DEPTH = { fg: [0.3, 1.6], mid: [1.6, 5], bg: [5, 60] } as const;
/** foreground props are allowed only in wide shots (character under `wide` of the frame height), in at most `shots` of the shots,
 *  covering under `cover` of the frame and never a character */
export const FG = { wide: 0.3, shots: 1 / 4, cover: 0.1 } as const;
