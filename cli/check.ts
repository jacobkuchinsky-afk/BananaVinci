// Check that projects are valid, and say what is wrong and on which line.
//
//   npm run check -- <project>...
//
// A project is a name in projects/ (my-video) or a path to a .banana file. Exit code 0 means valid.
// Library entries written as `{ id: boom, asset: explosion-sfx }` are filled in first: the asset is copied into media/.
import { checkProject } from '../server/checkProject';
import { findProjectFile, help, main, show } from './shared';

const targets = process.argv.slice(2);
if (!targets.length) help(import.meta.url, 2);

main(async () => {
  for (const target of targets) {
    try {
      const file = findProjectFile(target);
      const { project, errors, warnings, shortForm, copied } = await checkProject(file);
      for (const a of copied) console.log(`  copied asset "${a.asset}" to ${a.file} (library id "${a.id}")`);
      if (errors.length) throw new Error(`${show(file)} has errors:\n${errors.map((e) => `  ${e}`).join('\n')}`);
      const objects = project!.tracks.reduce((n, t) => n + t.objects.length, 0);
      console.log(`✓ ${show(file)}: valid (${project!.tracks.length} tracks, ${objects} objects, ${project!.library.length} library items)`);
      for (const w of warnings) console.log(`  warning: ${w}`);
      for (const w of shortForm) console.log(`  short form: ${w}`);
    } catch (e) {
      console.error(`✗ ${(e as Error).message}`);
      process.exitCode = 1;
    }
  }
});
