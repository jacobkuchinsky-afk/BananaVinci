import { closeVoicePanel, openVoicePanel, useVoice } from '../engine/voice';
import { findObject } from '../format/timeline';
import { animatedPaths } from '../format/values';
import { clearInOut, setIn, setOut, ZOOM_MAX, ZOOM_MIN } from '../state/actions';
import { editor, useEditor } from '../state/store';
import { COMMANDS, showKeys, tip, type CommandId } from './commands';
import { CommandButton } from './CommandButton';
import { Icon } from './icons';

function Tab({ id, about, children }: { id: CommandId; about: string; children: React.ReactNode }) {
  const { on, run, keys } = COMMANDS[id];
  const open = useEditor((s) => on!(s));
  return (
    <button className={open ? 'on' : ''} onClick={run} title={`${about} (${showKeys(keys![0])})`}>
      {children}
    </button>
  );
}

// the zoom slider is logarithmic: every step zooms by the same factor
const ZOOM_RANGE = ZOOM_MAX / ZOOM_MIN;
const toSlider = (zoom: number) => Math.round((Math.log(zoom / ZOOM_MIN) / Math.log(ZOOM_RANGE)) * 1000);
const fromSlider = (value: number) => ZOOM_MIN * ZOOM_RANGE ** (value / 1000);

export function Toolbar() {
  const zoom = useEditor((s) => s.zoom);
  const hasRange = useEditor((s) => s.inPoint !== null || s.outPoint !== null);
  const voiceOpen = useVoice((s) => s.open);
  const voiceBusy = useVoice((s) => s.status === 'recording' || s.status === 'countdown');
  const animated = useEditor((s) => {
    const obj = s.selection.length === 1 && findObject(s.project, s.selection[0])?.obj;
    return obj ? animatedPaths(obj).length : 0;
  });
  return (
    <div className="toolbar">
      <div className="tabs">
        <Tab id="showTimeline" about="Timeline">
          Timeline
        </Tab>
        <Tab id="showGraph" about="Animation: keyframe curves, easing and recording">
          <span className="kf-glyph">◆</span> Animation{animated > 0 && <span className="badge">{animated}</span>}
        </Tab>
        <Tab id="showTranscript" about="Transcript: speech-to-text with word timestamps, auto-captions">
          <Icon name="text" size={11} /> Transcript
        </Tab>
        <Tab id="showScript" about="Script: what you'll say and what's on screen, with a teleprompter that follows your voice">
          Script
        </Tab>
      </div>
      <CommandButton id="selectTool" icon="select" size={16} more="Drag clips to move, drag edges to trim. Alt+drag duplicates." />
      <CommandButton id="bladeTool" icon="blade" size={16} more="Click a clip to cut it. Shift+click cuts all tracks." />
      <CommandButton id="slipTool" icon="slip" size={16} more="Drag a clip to change which part of the source is shown." />
      <span className="sep" />
      <CommandButton id="split" icon="split" />
      <CommandButton id="snapping" icon="magnet" />
      <CommandButton id="addMarker" icon="marker" size={14} />
      <button className={`icon-btn mic-btn ${voiceOpen ? 'active' : ''} ${voiceBusy ? 'live' : ''}`} title="Record audio from a microphone (voice-over)" onClick={voiceOpen ? closeVoicePanel : openVoicePanel}>
        <Icon name="mic" size={15} />
      </button>
      <span className="sep" />
      <button className="btn ghost" style={{ height: 24, padding: '0 6px' }} title={tip('setIn')} onClick={setIn}>
        In
      </button>
      <button className="btn ghost" style={{ height: 24, padding: '0 6px' }} title={tip('setOut')} onClick={setOut}>
        Out
      </button>
      {hasRange && (
        <button className="icon-btn sm" title={tip('clearInOut')} onClick={clearInOut}>
          <Icon name="close" size={11} />
        </button>
      )}
      <span className="sep" />
      <CommandButton id="undo" icon="undo" />
      <CommandButton id="redo" icon="redo" />
      <span className="spacer" />
      <CommandButton id="zoomToFit" icon="fit" size={14} />
      <CommandButton id="zoomOut" icon="minus" size={14} />
      <input
        className="slider zoom-slider"
        type="range"
        min={0}
        max={1000}
        value={toSlider(zoom)}
        onChange={(e) => editor.set({ zoom: fromSlider(Number(e.target.value)) })}
        title="Timeline zoom (or Ctrl + scroll)"
      />
      <CommandButton id="zoomIn" icon="plus" size={14} />
    </div>
  );
}
