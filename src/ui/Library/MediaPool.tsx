import { useState } from 'react';
import { fontFamily } from '../../format/fonts';
import type { LibraryItem } from '../../format/schema';
import { saveLibraryItemAsAsset } from '../../state/assets';
import { addGenerator, addLibraryItem, GENERATORS, importFiles, removeLibraryItem, type GeneratorKind } from '../../state/library';
import { thumbUrl } from '../../state/mediaUrls';
import { editor, useEditor } from '../../state/store';
import { startItemDrag, tracksFor } from '../drag';
import { Icon, type IconName } from '../icons';
import { openContextMenu } from '../Menu';
import { EmptyDrop, FileDropArea, SearchBox, Thumb, useFilePicker } from './parts';

const GENERATOR_ICON: Record<GeneratorKind, { icon: IconName; color: string }> = {
  text: { icon: 'text', color: '#facc15' },
  shape: { icon: 'shape', color: '#3b82f6' },
  ellipse: { icon: 'shape', color: '#facc15' },
  solid: { icon: 'solid', color: '#8a8a92' },
  adjustment: { icon: 'adjust', color: '#a78bfa' },
};

export function MediaPool() {
  const library = useEditor((s) => s.project.library);
  const hasProject = useEditor((s) => !!s.projectName);
  const [query, setQuery] = useState('');
  const picker = useFilePicker(importFiles);
  const q = query.toLowerCase();
  const shown = library.filter((l) => [l.id, l.file, l.asset ?? ''].some((text) => text.toLowerCase().includes(q)));

  return (
    <FileDropArea onFiles={importFiles}>
      <div className="asset-bar">
        <SearchBox placeholder="Search media…" value={query} onChange={setQuery} />
        <button className="btn ghost" style={{ height: 26 }} onClick={picker.open} disabled={!hasProject} title="Import media files">
          <Icon name="upload" size={13} /> Import
        </button>
        {picker.input}
      </div>

      <div className="lib-section">Media · {library.length}</div>
      {library.length ? (
        <div className="lib-grid">
          {shown.map((item) => (
            <MediaItem key={item.id} item={item} />
          ))}
        </div>
      ) : (
        <EmptyDrop title="Drop images, video or audio here" hint="or click to browse" onClick={picker.open} />
      )}

      <div className="lib-section">Generators</div>
      <div className="gen-grid">
        {GENERATORS.map(({ kind, label }) => (
          <div
            key={kind}
            className="gen-item"
            draggable
            title="Drag onto the timeline, or double-click to add at the playhead"
            onDragStart={(e) => startItemDrag(e, { type: 'generator', id: kind }, ['video'])}
            onDoubleClick={() => addGenerator(kind)}
          >
            <span className="sw" style={{ color: GENERATOR_ICON[kind].color, background: 'var(--bg)' }}>
              <Icon name={GENERATOR_ICON[kind].icon} size={13} />
            </span>
            {label}
          </div>
        ))}
      </div>
    </FileDropArea>
  );
}

function MediaItem({ item }: { item: LibraryItem }) {
  const { id, kind, file, asset, duration } = item;
  const selected = useEditor((s) => s.selectedLibrary === id);
  const picture =
    kind === 'audio' ? (
      <Icon name="audio" size={26} style={{ color: '#6ee7d2' }} />
    ) : kind === 'font' ? (
      <span className="font-sample" style={{ fontFamily: `${fontFamily(id)}, sans-serif` }}>
        Aa
      </span>
    ) : undefined;
  return (
    <div
      className={`lib-item ${selected ? 'selected' : ''}`}
      draggable
      title={[id, file, asset && `from asset: ${asset}`].filter(Boolean).join('\n')}
      onDragStart={(e) => startItemDrag(e, { type: 'library', id }, tracksFor(item))}
      onClick={() => editor.set({ selectedLibrary: id, selection: [] })}
      onDoubleClick={() => addLibraryItem(id)}
      onContextMenu={(e) =>
        openContextMenu(e, [
          { label: 'Add at playhead', onClick: () => addLibraryItem(id) },
          asset ? { label: `From asset library: ${asset}`, disabled: true } : { label: 'Save to asset library', onClick: () => saveLibraryItemAsAsset(id) },
          '-',
          { label: 'Remove from library', onClick: () => removeLibraryItem(id) },
        ])
      }
    >
      <Thumb kind={kind} src={thumbUrl(item)} duration={duration}>
        {picture}
      </Thumb>
      <div className="lib-name">{id}</div>
    </div>
  );
}
