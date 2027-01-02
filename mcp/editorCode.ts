// Everything the MCP server uses from the editor. It has no logic of its own for projects: the tools only call these.
import { APP_DIR, ASSETS_DIR, PROJECTS_DIR } from '../server/paths';

export const folders = { app: APP_DIR, projects: PROJECTS_DIR, assets: ASSETS_DIR };

export { isInside } from '../server/paths';
export { createProject, listProjects, projectFile } from '../server/projects';
export { checkProject } from '../server/checkProject';
export { probe } from '../server/ffmpeg';
export { find3d, leaveNote } from '../server/programs';
export { bringBack, listShots, newShot, openClip, openStudio, useVersion } from '../server/scene3d';
export { checkEngine, loadSourceTranscripts, speechItems, transcribeProject, transcriptFiles } from '../server/transcribe';
export { cancelExport, drawStills, launchBrowser, openProjectPage, runExport } from '../server/headless';
export { listAssets } from '../server/assets/catalog';
export { useAsset } from '../server/assets/inProjects';
export { addRequest, requests } from '../server/assets/requests';
export { importKit } from '../server/assets/shortFormKit';
export { createStyle, listStyles, readStyle } from '../server/styles';

export { searchAssets } from '../src/format/assets';
export { countDeep } from '../src/format/groups';
export { closest } from '../src/format/hints';
export { parseProject } from '../src/format/parse';
export { end, projectDuration } from '../src/format/timeline';
export { timelineTranscript } from '../src/format/transcript';
export { describeIssue } from '../src/format/yamlDoc';
export type { Project, TimelineObject, Track } from '../src/format/schema';
