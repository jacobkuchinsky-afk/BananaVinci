// Messages that appear on top of the editor: short toasts, and the banner for a project file with errors.
import { useState } from 'react';
import { useEditor } from '../state/store';
import { Icon } from './icons';

export function Toasts() {
  const toasts = useEditor((s) => s.toasts);
  return (
    <div className="toasts">
      {toasts.map((t) => (
        <div key={t.id} className={`toast ${t.kind}`}>
          {t.text}
        </div>
      ))}
    </div>
  );
}

export function DiskErrorBanner() {
  const errors = useEditor((s) => s.diskErrors);
  const file = useEditor((s) => s.projectFile);
  const [dismissed, setDismissed] = useState<typeof errors>(null);
  if (!errors || dismissed === errors) return null;
  return (
    <div className="banner">
      <button className="icon-btn sm" style={{ float: 'right', color: '#fecaca' }} title="Hide (the status dot stays red until the file is fixed)" onClick={() => setDismissed(errors)}>
        <Icon name="close" size={12} />
      </button>
      <h4>⚠ {file} can't be loaded, so the editor is keeping the last good version</h4>
      <ul>
        {errors.slice(0, 8).map((e, i) => (
          <li key={i}>
            {e.line ? `line ${e.line}` : ''} {e.path && <b>{e.path}</b>}: {e.message}
          </li>
        ))}
        {errors.length > 8 && <li>…and {errors.length - 8} more</li>}
      </ul>
      <div className="hint">Fix the file and save it: it will reload automatically. Autosave is paused so the broken file isn't overwritten.</div>
    </div>
  );
}
