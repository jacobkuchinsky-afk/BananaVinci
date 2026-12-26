// Everything a person can do from a menu, a keyboard shortcut or a toolbar button. This table is the only place where a
// command's name and keys are written down: the menu bar, right-click menus, tooltips and the shortcut list all read it.
//
// To add a command, add an entry to COMMANDS. Its keys work right away and it shows up in the shortcut list. To put it
// in a menu, add its id in MenuBar.tsx.
import { pause, shuttle, togglePlay } from '../engine/playback';
import { toggleRecording } from '../engine/recorder';
import { cancelVoice, stopVoice, useVoice } from '../engine/voice';
import { findObject, projectDuration } from '../format/timeline';
import {
  addMarker,
  clearInOut,
  copySelected,
  cutSelected,
  deleteSelected,
  duplicateSelected,
  groupSelected,
  jumpToEdit,
  newTrack,
  nudge,
  nudgeOnScreen,
  paste,
  saveNow,
  selectAll,
  setIn,
  setOut,
  splitAtPlayhead,
  toggleEnabled,
  ungroupSelected,
  zoomBy,
  zoomToFit,
} from '../state/actions';
import { addGenerator } from '../state/library';
import { fileUrl } from '../state/mediaUrls';
import { editor, redo, select, setPlayhead, undo, type EditorState } from '../state/store';
import { setAutosave } from '../state/sync';
import { hasPasteTarget } from './assetPaste';
import { deleteGraphKeys } from './Graph/keys';

export interface Command {
  group: 'Playback' | 'Tools' | 'Editing' | 'Animation' | 'Timeline' | 'Project';
  label: string;
  /** Shortcuts, as they are shown: 'Ctrl+Shift+Z'. Ctrl is also Cmd on a Mac. See `keyOf` for the names of keys. */
  keys?: string[];
  run: () => void;
  /** When it can be used. Without it: always. */
  enabled?: (s: EditorState) => boolean;
  /** For a switch: whether it is on. */
  on?: (s: EditorState) => boolean;
}

const hasSelection = (s: EditorState) => s.selection.length > 0;
const isTool = (tool: EditorState['tool']) => ({ on: (s: EditorState) => s.tool === tool, run: () => editor.set({ tool }) });
const isTab = (bottomTab: EditorState['bottomTab']) => ({ on: (s: EditorState) => s.bottomTab === bottomTab, run: () => editor.set({ bottomTab }) });
const dialog = (name: EditorState['dialog']) => ({ run: () => editor.set({ dialog: name }) });

function step(seconds: number) {
  if (editor.get().playing) pause();
  setPlayhead(editor.get().playhead + seconds);
}
const frame = () => 1 / editor.get().project.project.fps;

const table = {
  play: { group: 'Playback', label: 'Play / pause', keys: ['Space'], run: togglePlay },
  playBackward: { group: 'Playback', label: 'Play backwards (press again: faster)', keys: ['J'], run: () => shuttle(-1) },
  stop: { group: 'Playback', label: 'Stop', keys: ['K'], run: () => shuttle(0) },
  playForward: { group: 'Playback', label: 'Play forwards (press again: faster)', keys: ['L'], run: () => shuttle(1) },
  frameBack: { group: 'Playback', label: 'Back one frame', keys: ['←'], run: () => step(-frame()) },
  frameForward: { group: 'Playback', label: 'Forward one frame', keys: ['→'], run: () => step(frame()) },
  secondBack: { group: 'Playback', label: 'Back one second', keys: ['Shift+←'], run: () => step(-1) },
  secondForward: { group: 'Playback', label: 'Forward one second', keys: ['Shift+→'], run: () => step(1) },
  previousEdit: { group: 'Playback', label: 'Previous edit or marker', keys: ['↑'], run: () => jumpToEdit(-1) },
  nextEdit: { group: 'Playback', label: 'Next edit or marker', keys: ['↓'], run: () => jumpToEdit(1) },
  goToStart: { group: 'Playback', label: 'Go to start', keys: ['Home'], run: () => setPlayhead(0) },
  goToEnd: { group: 'Playback', label: 'Go to end', keys: ['End'], run: () => setPlayhead(projectDuration(editor.get().project)) },
  loop: { group: 'Playback', label: 'Loop', keys: ['Ctrl+L'], on: (s) => s.loop, run: () => editor.set((s) => ({ loop: !s.loop })) },

  selectTool: { group: 'Tools', label: 'Selection / trim tool', keys: ['A'], ...isTool('select') },
  bladeTool: { group: 'Tools', label: 'Blade / cut tool', keys: ['B'], ...isTool('blade') },
  slipTool: { group: 'Tools', label: 'Slip tool', keys: ['Y'], ...isTool('slip') },
  snapping: { group: 'Tools', label: 'Snapping', keys: ['N'], on: (s) => s.snapping, run: () => editor.set((s) => ({ snapping: !s.snapping })) },

  undo: { group: 'Editing', label: 'Undo', keys: ['Ctrl+Z'], enabled: (s) => s.past.length > 0, run: undo },
  redo: { group: 'Editing', label: 'Redo', keys: ['Ctrl+Shift+Z', 'Ctrl+Y'], enabled: (s) => s.future.length > 0, run: redo },
  split: { group: 'Editing', label: 'Split at playhead', keys: ['Ctrl+B'], run: splitAtPlayhead },
  cut: { group: 'Editing', label: 'Cut', keys: ['Ctrl+X'], enabled: hasSelection, run: cutSelected },
  copy: { group: 'Editing', label: 'Copy', keys: ['Ctrl+C'], enabled: hasSelection, run: copySelected },
  paste: { group: 'Editing', label: 'Paste at playhead', keys: ['Ctrl+V'], run: () => paste() },
  duplicate: { group: 'Editing', label: 'Duplicate', keys: ['Ctrl+D'], enabled: hasSelection, run: duplicateSelected },
  group: { group: 'Editing', label: 'Group', keys: ['Ctrl+G'], enabled: (s) => s.selection.length > 1, run: groupSelected },
  ungroup: {
    group: 'Editing',
    label: 'Ungroup',
    keys: ['Ctrl+Shift+G'],
    enabled: (s) => s.selection.some((id) => findObject(s.project, id)?.obj.type === 'group'),
    run: ungroupSelected,
  },
  delete: { group: 'Editing', label: 'Delete', keys: ['Del'], enabled: hasSelection, run: () => void ((editor.get().bottomTab === 'graph' && deleteGraphKeys()) || deleteSelected()) },
  rippleDelete: { group: 'Editing', label: 'Ripple delete (close the gap)', keys: ['Shift+Del'], enabled: hasSelection, run: () => deleteSelected(true) },
  toggleEnabled: { group: 'Editing', label: 'Enable / disable', keys: ['D'], enabled: hasSelection, run: toggleEnabled },
  nudgeLeft: { group: 'Editing', label: 'Move one frame earlier', keys: [','], enabled: hasSelection, run: () => nudge(-1) },
  nudgeRight: { group: 'Editing', label: 'Move one frame later', keys: ['.'], enabled: hasSelection, run: () => nudge(1) },
  nudgeLeftFar: { group: 'Editing', label: 'Move ten frames earlier', keys: ['Shift+,'], enabled: hasSelection, run: () => nudge(-10) },
  nudgeRightFar: { group: 'Editing', label: 'Move ten frames later', keys: ['Shift+.'], enabled: hasSelection, run: () => nudge(10) },
  selectAll: { group: 'Editing', label: 'Select all', keys: ['Ctrl+A'], run: selectAll },
  deselect: { group: 'Editing', label: 'Deselect', keys: ['Esc'], run: () => select([]) },

  record: { group: 'Animation', label: 'Record motion', keys: ['R'], on: (s) => s.recording, run: toggleRecording },

  addMarker: { group: 'Timeline', label: 'Add marker', keys: ['M'], run: () => addMarker() },
  setIn: { group: 'Timeline', label: 'Set In point', keys: ['I'], run: setIn },
  setOut: { group: 'Timeline', label: 'Set Out point', keys: ['O'], run: setOut },
  clearInOut: { group: 'Timeline', label: 'Clear In and Out', keys: ['Alt+X'], run: clearInOut },
  addText: { group: 'Timeline', label: 'Add text', keys: ['T'], run: () => addGenerator('text') },
  addVideoTrack: { group: 'Timeline', label: 'Add video track', run: () => newTrack('video') },
  addAudioTrack: { group: 'Timeline', label: 'Add audio track', run: () => newTrack('audio') },
  zoomIn: { group: 'Timeline', label: 'Zoom in', keys: ['+', '='], run: () => zoomBy(1.4) },
  zoomOut: { group: 'Timeline', label: 'Zoom out', keys: ['-', '_'], run: () => zoomBy(1 / 1.4) },
  zoomToFit: { group: 'Timeline', label: 'Zoom to fit', keys: ['Shift+Z'], run: zoomToFit },
  showTimeline: { group: 'Timeline', label: 'Timeline tab', keys: ['Shift+1'], ...isTab('timeline') },
  showGraph: { group: 'Timeline', label: 'Animation tab', keys: ['Shift+2'], ...isTab('graph') },
  showTranscript: { group: 'Timeline', label: 'Transcript tab', keys: ['Shift+3'], ...isTab('transcript') },
  showScript: { group: 'Timeline', label: 'Script tab', keys: ['Shift+4'], ...isTab('script') },

  newProject: { group: 'Project', label: 'New project…', ...dialog('new') },
  openProject: { group: 'Project', label: 'Open project…', keys: ['Ctrl+O'], ...dialog('projects') },
  save: { group: 'Project', label: 'Save', keys: ['Ctrl+S'], run: saveNow },
  saveAs: { group: 'Project', label: 'Save as…', keys: ['Ctrl+Shift+S'], ...dialog('saveAs') },
  autosave: { group: 'Project', label: 'Autosave', on: (s) => s.autosave, run: () => setAutosave(!editor.get().autosave) },
  export: { group: 'Project', label: 'Export MP4…', keys: ['Ctrl+E'], ...dialog('export') },
  viewFile: { group: 'Project', label: 'View project file (YAML)', run: () => void window.open(fileUrl(editor.get().projectFile.split('/').pop()!), '_blank') },
  shortcuts: { group: 'Project', label: 'Keyboard shortcuts', keys: ['?'], ...dialog('shortcuts') },
} satisfies Record<string, Command>;

export type CommandId = keyof typeof table;
export const COMMANDS: Record<CommandId, Command> = table;

/** Mouse gestures, listed with the shortcuts. */
export const GESTURES: { group: Command['group']; keys: string; label: string }[] = [
  { group: 'Tools', keys: 'Alt + drag', label: 'Duplicate while dragging' },
  { group: 'Tools', keys: 'Ctrl + scroll', label: 'Zoom the timeline around the mouse' },
  { group: 'Tools', keys: 'Shift + scroll', label: 'Scroll the timeline sideways (or scroll over the ruler)' },
  { group: 'Tools', keys: 'Middle-drag', label: 'Grab and pan the timeline' },
  { group: 'Tools', keys: 'Overview strip', label: 'Click to jump, drag the box to scroll, drag its edges to zoom' },
  { group: 'Editing', keys: 'Alt + arrows', label: 'Move the selection on screen by 1 px (Shift: 10 px)' },
  { group: 'Editing', keys: 'Drag in viewer', label: 'Move the object, with its whole animation' },
  { group: 'Editing', keys: 'Alt + drag in viewer', label: 'Change only this moment (adds a keyframe)' },
  { group: 'Animation', keys: '◆ in the Inspector', label: 'Add or remove a keyframe at the playhead' },
  { group: 'Animation', keys: 'Double-click graph', label: 'Add a keyframe' },
];

// ----------------------------------------------------------------------------- keys
const KEY_NAMES: Record<string, string> = {
  ' ': 'Space',
  ArrowLeft: '←',
  ArrowRight: '→',
  ArrowUp: '↑',
  ArrowDown: '↓',
  Delete: 'Del',
  Backspace: 'Del',
  Escape: 'Esc',
  '<': 'Shift+,',
  '>': 'Shift+.',
};

type KeyPress = Pick<KeyboardEvent, 'key' | 'code' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'>;

/** The name of a key press, as it is written in COMMANDS: 'Ctrl+Shift+Z', 'Alt+X', '?', '←'. */
export function keyOf(e: KeyPress): string {
  let key = KEY_NAMES[e.key] ?? e.key;
  let shift = e.shiftKey;
  // Shift+1 types a different character on every keyboard layout, and Alt+letter does on a Mac: go by the key itself
  if (shift && e.code.startsWith('Digit')) key = e.code.slice(5);
  else if (e.altKey && e.code.startsWith('Key')) key = e.code.slice(3);
  else if (e.key.length === 1 && e.key !== ' ') {
    const letter = e.key.toLowerCase() !== e.key.toUpperCase();
    if (letter) key = e.key.toUpperCase();
    else shift = false; // '?' already says that Shift was held
  }
  return [(e.ctrlKey || e.metaKey) && 'Ctrl', e.altKey && 'Alt', shift && 'Shift', key].filter(Boolean).join('+');
}

const byKey = new Map(Object.values(COMMANDS).flatMap((c) => (c.keys ?? []).map((k) => [k, c] as const)));

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
/** Keys as this computer's keyboard names them. */
export const showKeys = (keys: string) => (isMac ? keys.replace(/Ctrl ?\+ ?/g, '⌘').replace(/Alt ?\+ ?/g, '⌥').replace(/Shift ?\+ ?/g, '⇧') : keys);

/** A tooltip: the command's name with its shortcut. */
export function tip(id: CommandId, more = ''): string {
  const { label, keys } = COMMANDS[id];
  return `${label}${keys ? ` (${showKeys(keys[0])})` : ''}${more && `\n${more}`}`;
}

// ----------------------------------------------------------------------------- the keyboard
const isTyping = (el: EventTarget | null) => el instanceof HTMLElement && (['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName) || el.isContentEditable);
const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

/** Does what a key press asks for. Returns false when it means nothing here, so the browser can handle it. */
function press(e: KeyboardEvent): boolean {
  const s = editor.get();
  const keys = keyOf(e);

  // a voice-over take is running: Space ends it, Esc throws it away
  const { status } = useVoice.getState();
  if ((status === 'recording' || status === 'countdown') && (keys === 'Space' || keys === 'Esc')) {
    if (keys === 'Space' && status === 'recording') stopVoice();
    else cancelVoice();
    return true;
  }
  if (s.dialog) {
    if (keys !== 'Esc') return false;
    editor.set({ dialog: null });
    return true;
  }
  if (e.altKey && ARROWS[e.key] && s.selection.length) {
    const [x, y] = ARROWS[e.key];
    const px = e.shiftKey ? 10 : 1;
    nudgeOnScreen(x * px, y * px);
    return true;
  }
  if (keys === 'Ctrl+V' && hasPasteTarget()) return false; // an asset request takes this paste

  const command = byKey.get(keys);
  if (!command) return false;
  if (!command.enabled || command.enabled(s)) command.run();
  return true;
}

export function installShortcuts() {
  window.addEventListener('keydown', (e) => {
    if (!isTyping(e.target) && press(e)) e.preventDefault();
  });
}
