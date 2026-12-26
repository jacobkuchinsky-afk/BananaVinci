// Pieces shared by the media pool and the asset library.
import { useRef, useState, type DragEvent, type ReactNode } from 'react';
import { MEDIA_ACCEPT } from '../../format/mediaTypes';
import type { LibraryItem } from '../../format/schema';
import { hasFiles } from '../drag';
import { Icon } from '../icons';
import { MEDIA_ICON } from '../labels';
import { durLabel } from '../time';

/** Opens the browser's file picker. Render `input` somewhere and call `open` from a button. */
export function useFilePicker(onFiles: (files: File[]) => void, multiple = true) {
  const ref = useRef<HTMLInputElement>(null);
  const input = (
    <input
      ref={ref}
      type="file"
      hidden
      multiple={multiple}
      accept={MEDIA_ACCEPT}
      onChange={(e) => {
        const files = [...(e.target.files ?? [])];
        e.target.value = ''; // so that picking the same file again counts as a change
        if (files.length) onFiles(files);
      }}
    />
  );
  return { input, open: () => ref.current?.click() };
}

/** A panel body that files can be dropped on. */
export function FileDropArea({ onFiles, children }: { onFiles: (files: File[]) => void; children: ReactNode }) {
  const [over, setOver] = useState(false);
  const drop = (e: DragEvent) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    setOver(false);
    onFiles([...e.dataTransfer.files]);
  };
  return (
    <div
      className={`panel-body ${over ? 'drop-over' : ''}`}
      onDragOver={(e) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setOver(false)}
      onDrop={drop}
    >
      {children}
    </div>
  );
}

export function SearchBox({ value, placeholder, onChange }: { value: string; placeholder: string; onChange: (v: string) => void }) {
  return (
    <div className="search-box">
      <input className="input" placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} />
      <Icon name="search" size={12} />
    </div>
  );
}

/** The big "drop here" box shown when a library is empty. */
export function EmptyDrop({ title, hint, onClick }: { title: string; hint: ReactNode; onClick?: () => void }) {
  return (
    <div className="lib-drop" onClick={onClick} style={{ cursor: onClick ? 'pointer' : 'default' }}>
      <Icon name={onClick ? 'upload' : 'image'} size={22} />
      <div style={{ marginTop: 6, color: 'var(--text-2)' }}>{title}</div>
      <div style={{ fontSize: 11, marginTop: 2 }}>{hint}</div>
    </div>
  );
}

/** The picture of a media file in a grid. `children` replaces the picture, `src` is its thumbnail. */
export function Thumb({ kind, src, duration, children }: { kind: LibraryItem['kind']; src?: string; duration?: number; children?: ReactNode }) {
  const [broken, setBroken] = useState(false);
  return (
    <div className="lib-thumb">
      {children ?? (src && !broken ? <img src={src} onError={() => setBroken(true)} loading="lazy" /> : <Icon name={MEDIA_ICON[kind]} size={24} style={{ color: 'var(--dim)' }} />)}
      <span className="badge">
        <Icon name={MEDIA_ICON[kind]} size={9} />
      </span>
      {duration !== undefined && <span className="dur">{durLabel(duration)}</span>}
    </div>
  );
}
