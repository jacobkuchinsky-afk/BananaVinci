// Check that projects are valid, and say what is wrong and on which line.
//
//   npm run check -- <project>...
//
// A project is a name in projects/ (my-video) or a path to a .banana file. Exit code 0 means valid.
// Library entries written as `{ id: boom, asset: explosion-sfx }` are filled in first: the asset is copied into media/.
import { shortFormWarnings } from '../src/format/shortForm';
import { describeIssue } from '../src/format/yamlDoc';
import { resolveAssetRefs } from '../server/assets/inProjects';
import { findProjectFile, help, main, readProjectFile, show } from './shared';

const targets = process.argv.slice(2);
if (!targets.length) help(import.meta.url, 2);

main(async () => {
  for (const target of targets) {
    try {
      const file = findProjectFile(target);
      const assets = await resolveAssetRefs(file);
      for (const a of assets.resolved) console.log(`  copied asset "${a.asset}" to ${a.file} (library id "${a.id}")`);
      for (const e of assets.errors) console.log(`  asset error: ${e}`);
      const { project, warnings } = readProjectFile(file);
      const objects = project.tracks.reduce((n, t) => n + t.objects.length, 0);
      console.log(`✓ ${show(file)}: valid (${project.tracks.length} tracks, ${objects} objects, ${project.library.length} library items)`);
      for (const w of warnings) console.log(`  warning: ${describeIssue(w)}`);
      for (const w of shortFormWarnings(project)) console.log(`  short form: ${w}`);
    } catch (e) {
      console.error(`✗ ${(e as Error).message}`);
      process.exitCode = 1;
    }
  }
});
