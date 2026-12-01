// Ember Dunes — hand-in builder.
// Copies the playable game and its screenshots into the output folder,
// then asks the kit helper to describe everything as a dossier.

import { cpSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildDossier } from "./vendor/makefun-game.ts";

const repoDir = dirname(fileURLToPath(import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";

// Size limits the judge enforces on the finished hand-in.
const caps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  mkdirSync(outDir, { recursive: true });
  cpSync(join(repoDir, "game"), join(outDir, "game"), { recursive: true });
  cpSync(join(repoDir, "screenshots"), join(outDir, "screenshots"), {
    recursive: true,
  });
  const dossier = buildDossier(outDir, caps);
  writeFileSync(join(outDir, "dossier.json"), dossier);
  console.log("Ember Dunes hand-in written to", outDir);
} catch (err) {
  console.error("hand-in failed:", err);
  process.exitCode = 1;
}
