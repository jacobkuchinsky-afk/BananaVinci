// Rewrite projects the way the editor saves them: every property written out, in a fixed order.
//
//   npm run normalize -- <project>...
import fs from 'node:fs';
import { serializeProject } from '../src/format/serialize';
import { findProjectFile, help, main, readProjectFile, show } from './shared';

const targets = process.argv.slice(2);
if (!targets.length) help(import.meta.url, 2);

main(() => {
  for (const file of targets.map(findProjectFile)) {
    fs.writeFileSync(file, serializeProject(readProjectFile(file).project));
    console.log(`✓ normalized ${show(file)}`);
  }
});
