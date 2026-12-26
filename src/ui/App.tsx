import { useState, type CSSProperties, type PointerEvent as Press } from 'react';
import { loadSetting, saveSetting } from '../state/storage';
import { useEditor } from '../state/store';
import { Dialogs } from './dialogs/Dialogs';
import { trackPointer } from './drag';
import { GraphEditor } from './Graph/GraphEditor';
import { Inspector } from './Inspector/Inspector';
import { LibraryPanel } from './Library/LibraryPanel';
import { ContextMenuHost } from './Menu';
import { MenuBar } from './MenuBar';
import { DiskErrorBanner, Toasts } from './Notices';
import { ScriptPanel } from './Speech/ScriptPanel';
import { Timeline } from './Timeline/Timeline';
import { Toolbar } from './Toolbar';
import { TranscriptPanel } from './Speech/TranscriptPanel';
import { Viewer } from './Viewer/Viewer';
import { VoicePanel } from './Speech/VoicePanel';

const TABS = { timeline: Timeline, graph: GraphEditor, transcript: TranscriptPanel, script: ScriptPanel };

/** Panel sizes in pixels. */
const DEFAULT_SIZES = { library: 300, inspector: 330, timeline: 360 };
type Panel = keyof typeof DEFAULT_SIZES;

export function App() {
  const [sizes, setSizes] = useState(() => ({ ...DEFAULT_SIZES, ...loadSetting('sizes', {}) }));
  const [resizing, setResizing] = useState<Panel | null>(null);
  const BottomPanel = TABS[useEditor((s) => s.bottomTab)];

  const startResize = (panel: Panel) => (e: Press) => {
    e.preventDefault();
    setResizing(panel);
    let next = sizes;
    trackPointer(
      (ev) => {
        const dx = ev.clientX - e.clientX;
        const grown = { library: dx, inspector: -dx, timeline: e.clientY - ev.clientY }[panel];
        const [min, max] = panel === 'timeline' ? [140, innerHeight - 220] : [200, innerWidth / 2.5];
        next = { ...sizes, [panel]: Math.round(Math.min(max, Math.max(min, sizes[panel] + grown))) };
        setSizes(next);
      },
      () => {
        setResizing(null);
        saveSetting('sizes', next);
      },
    );
  };
  const splitter = (panel: Panel) => <div className={`splitter ${panel === 'timeline' ? 'h' : 'v'} ${resizing === panel ? 'active' : ''}`} onPointerDown={startResize(panel)} />;
  const style = { '--lib-w': `${sizes.library}px`, '--insp-w': `${sizes.inspector}px`, '--timeline-h': `${sizes.timeline}px` } as CSSProperties;

  return (
    <div className="app" style={style}>
      <MenuBar />
      <div className="top">
        <LibraryPanel />
        {splitter('library')}
        <Viewer />
        {splitter('inspector')}
        <Inspector />
      </div>
      {splitter('timeline')}
      <div className="panel" style={{ minHeight: 0 }}>
        <Toolbar />
        <BottomPanel />
      </div>
      <VoicePanel />
      <ContextMenuHost />
      <Dialogs />
      <DiskErrorBanner />
      <Toasts />
    </div>
  );
}
