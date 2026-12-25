/**
 * BotArena entry point (Node 22, no dependencies).
 *
 * Copies the deliverables to /output as the make.fun kit requires:
 *   /output/game/          static browser app (open game/index.html)
 *   /output/screenshots/   4 PNG screenshots
 *   /output/dossier.json   entry metadata
 *
 * Usage: node main.ts [outputDir]   (outputDir defaults to /output)
 * Only erasable TypeScript syntax is used, so Node 22 type stripping
 * can run this file directly with no build step.
 */
import { cpSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root: string = dirname(fileURLToPath(import.meta.url));
const outputDir: string = process.argv[2] ?? '/output';

function copyInto(source: string, destination: string): void {
  if (!existsSync(source)) {
    throw new Error(`Missing deliverable: ${source}`);
  }
  cpSync(source, destination, { recursive: true });
  console.log(`copied ${source} -> ${destination}`);
}

mkdirSync(outputDir, { recursive: true });
copyInto(join(root, 'game'), join(outputDir, 'game'));
copyInto(join(root, 'screenshots'), join(outputDir, 'screenshots'));
copyInto(join(root, 'dossier.json'), join(outputDir, 'dossier.json'));
console.log('BotArena deliverables written to', outputDir);
