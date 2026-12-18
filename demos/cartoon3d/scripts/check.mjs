// Runs an episode's checks.ts in node without rendering (camera, contacts, depth, micro-life): PASS / FAIL with numbers.
//   node scripts/check.mjs src/videos/painted_room/checks.ts      (npm run check:cartoon3d runs this one)
// Bundles the file with esbuild (already installed by Remotion) into out/, then runs it; the exit code is the checker's.
import { build } from "esbuild";
import { spawnSync } from "node:child_process";
const entry = process.argv[2] ?? "src/videos/painted_room/checks.ts", out = "out/checks.cjs";
await build({ entryPoints: [entry], bundle: true, platform: "node", outfile: out, logLevel: "error" });
process.exit(spawnSync(process.execPath, [out], { stdio: "inherit" }).status ?? 1);
