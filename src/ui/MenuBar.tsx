import { useEffect, useRef, useState } from 'react';
import { addGenerator, GENERATORS } from '../state/library';
import { newShot3d, use3d } from '../state/scene3d';
import { useEditor } from '../state/store';
import { COMMANDS, showKeys } from './commands';
import { CommandButton } from './CommandButton';
import { Icon, Logo } from './icons';
import { MenuItems, type MenuEntry } from './Menu';

const MENUS: Record<string, MenuEntry[]> = {
  File: ['newProject', 'openProject', '-', 'save', 'saveAs', 'autosave', '-', 'export', '-', 'viewFile'],
  Edit: ['undo', 'redo', '-', 'cut', 'copy', 'paste', 'duplicate', 'group', 'ungroup', '-', 'delete', 'rippleDelete', '-', 'selectAll'],
  Timeline: ['split', 'addMarker', 'snapping', '-', 'addVideoTrack', 'addAudioTrack', '-', 'zoomToFit'],
  Insert: GENERATORS.map((g) => ({ label: g.label, onClick: () => addGenerator(g.kind) })),
  Help: ['shortcuts', { label: 'File format reference', onClick: () => window.open('/docs/BANANA_FORMAT.md', '_blank') }],
};

export function MenuBar() {
  const [open, setOpen] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const name = useEditor((s) => s.project.project.name);
  const file = useEditor((s) => s.projectFile);
  const autosave = useEditor((s) => s.autosave);
  const has3d = use3d((s) => s.installed);

  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(null);
    window.addEventListener('pointerdown', close);
    return () => window.removeEventListener('pointerdown', close);
  }, [open]);

  return (
    <div className="menubar" ref={ref}>
      <div className="brand">
        <Logo />
        <span>
          Banana<b>Vinci</b>
        </span>
      </div>
      {Object.entries(MENUS).map(([title, items]) => (
        <div key={title} style={{ position: 'relative' }}>
          <button className={`menu-btn ${open === title ? 'open' : ''}`} onClick={() => setOpen(open === title ? null : title)} onPointerEnter={() => open && setOpen(title)}>
            {title}
          </button>
          {open === title && (
            <div className="menu" style={{ left: 0 }}>
              <MenuItems items={title === 'Insert' && has3d ? [...items, '-', { label: 'New 3D shot', onClick: newShot3d }] : items} onPick={() => setOpen(null)} />
            </div>
          )}
        </div>
      ))}
      <div className="title">
        {name}
        <span className="file">{file}</span>
      </div>
      <span className="spacer" />
      <span className="save-state" title={autosave ? 'Autosave is on. Edits to the file from outside (for example by an AI) reload automatically.' : 'Autosave is off'}>
        <SaveState />
      </span>
      <CommandButton id="shortcuts" icon="keyboard" />
      <button className="btn primary" style={{ marginLeft: 6, height: 24 }} onClick={COMMANDS.export.run}>
        <Icon name="export" size={13} /> Export
      </button>
    </div>
  );
}

function SaveState() {
  const { diskErrors, saving, dirty, autosave } = useEditor();
  const [dot, text] = diskErrors
    ? ['err', 'File has errors']
    : saving
      ? ['dirty', 'Saving…']
      : dirty
        ? ['dirty', autosave ? 'Unsaved' : `Unsaved (${showKeys('Ctrl+S')})`]
        : ['ok', 'Saved · live-synced'];
  return (
    <>
      <span className={`dot ${dot}`} /> {text}
    </>
  );
}
