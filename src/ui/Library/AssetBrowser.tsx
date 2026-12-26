// The asset library (assets/assets.yaml): media that every project can use.
import { useMemo, useState, type KeyboardEvent } from 'react';
import { searchAssets } from '../../format/assets';
import type { LibraryAsset } from '../../shared/protocol';
import { assetFileUrl, ensureAssetInProject, placeAsset, removeAsset, unlinkFolder, updateAsset, uploadAssets, useAssets } from '../../state/assets';
import { toast, useEditor } from '../../state/store';
import { startItemDrag, tracksFor } from '../drag';
import { Icon } from '../icons';
import { openContextMenu } from '../Menu';
import { durLabel } from '../time';
import { AddPathDialog } from './AddPathDialog';
import { EmptyDrop, FileDropArea, SearchBox, Thumb, useFilePicker } from './parts';
import { useSoundPreview } from './useSoundPreview';

const KINDS = [
  { kind: null, label: 'All' },
  { kind: 'image', label: 'Images' },
  { kind: 'video', label: 'Video' },
  { kind: 'audio', label: 'Audio' },
] as const;

/** The most used tags, for the filter row. */
function commonTags(assets: LibraryAsset[], count = 16): string[] {
  const uses = new Map<string, number>();
  for (const tag of assets.flatMap((a) => a.tags)) uses.set(tag, (uses.get(tag) ?? 0) + 1);
  return [...uses]
    .sort(([a, usesA], [b, usesB]) => usesB - usesA || a.localeCompare(b))
    .slice(0, count)
    .map(([tag]) => tag);
}

export function AssetBrowser() {
  const { assets, folders, loaded, error } = useAssets();
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<LibraryAsset['kind'] | null>(null);
  const [tag, setTag] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [addingPath, setAddingPath] = useState(false);
  const sound = useSoundPreview();
  const picker = useFilePicker(uploadAssets);
  const tags = useMemo(() => commonTags(assets), [assets]);
  const details = assets.find((a) => a.name === selected);
  const shown = searchAssets(
    assets.filter((a) => (!kind || a.kind === kind) && (!tag || a.tags.includes(tag))),
    query,
  );

  return (
    <FileDropArea onFiles={uploadAssets}>
      <div className="asset-bar">
        <SearchBox placeholder="Search name, tag, description…" value={query} onChange={setQuery} />
        <button className="icon-btn" title="Add files to the asset library (copied in)" onClick={picker.open}>
          <Icon name="plus" size={14} />
        </button>
        <button className="icon-btn" title="Add or link a folder or file by its path" onClick={() => setAddingPath(true)}>
          <Icon name="folder" size={14} />
        </button>
        {picker.input}
      </div>

      <div className="chip-row">
        {KINDS.map((k) => (
          <button key={k.label} className={`chip ${kind === k.kind ? 'on' : ''}`} onClick={() => setKind(k.kind)}>
            {k.label}
          </button>
        ))}
      </div>
      {tags.length > 0 && (
        <div className="chip-row tags">
          {tags.map((t) => (
            <button key={t} className={`chip tag ${tag === t ? 'on' : ''}`} onClick={() => setTag(tag === t ? null : t)}>
              #{t}
            </button>
          ))}
        </div>
      )}

      <div className="lib-section">Asset library · {shown.length === assets.length ? assets.length : `${shown.length} of ${assets.length}`}</div>
      {error ? (
        <div className="hint error" style={{ padding: '4px 10px', whiteSpace: 'pre-wrap' }}>
          {error}
        </div>
      ) : loaded && !assets.length ? (
        <EmptyDrop title="Drop files here to start your asset library" hint="or use the folder button to link a folder" onClick={picker.open} />
      ) : (
        <div className="lib-grid">
          {shown.map((a) => (
            <AssetItem key={a.name} asset={a} selected={selected === a.name} playing={sound.playing === a.name} onSelect={() => setSelected(a.name)} onPreview={() => sound.toggle(a)} />
          ))}
        </div>
      )}
      {details && <AssetDetails key={details.name} asset={details} onRenamed={setSelected} onClose={() => setSelected(null)} />}

      {folders.length > 0 && <div className="lib-section">Linked folders</div>}
      {folders.map((f) => (
        <div key={f.path} className="linked-folder" title={f.path}>
          <Icon name="folder" size={12} />
          <span className="path">{f.path}</span>
          <button className="icon-btn sm" title="Unlink this folder" onClick={() => confirm(`Unlink ${f.path}?\n\nIts files stay where they are.`) && unlinkFolder(f.path)}>
            <Icon name="close" size={11} />
          </button>
        </div>
      ))}

      <div className="hint" style={{ padding: '10px 10px 14px' }}>
        Shared by every project. Drag onto the timeline or double-click to use. In a .banana file, write <code>{'{ id: boom, asset: explosion-sfx }'}</code> in <code>library</code>.
      </div>
      {addingPath && <AddPathDialog onClose={() => setAddingPath(false)} />}
    </FileDropArea>
  );
}

/** An asset can only be placed when a project is open and its file still exists. */
const useCanPlace = (a: LibraryAsset) => useEditor((s) => !!s.projectName) && !a.missing;

function AssetItem({ asset: a, selected, playing, onSelect, onPreview }: { asset: LibraryAsset; selected: boolean; playing: boolean; onSelect: () => void; onPreview: () => void }) {
  const canPlace = useCanPlace(a);
  const addToPool = async () => {
    const id = await ensureAssetInProject(a.name);
    if (id) toast(`"${a.name}" is in the Media Pool as ${id}`, 'success');
  };
  return (
    <div
      className={`lib-item ${selected ? 'selected' : ''} ${a.missing ? 'missing' : ''}`}
      draggable={canPlace}
      title={[a.name, a.description, a.tags.map((t) => `#${t}`).join(' '), a.missing && '(file missing)'].filter(Boolean).join('\n')}
      onDragStart={(e) => startItemDrag(e, { type: 'asset', id: a.name }, tracksFor(a))}
      onClick={onSelect}
      onDoubleClick={() => canPlace && placeAsset(a.name)}
      onContextMenu={(e) =>
        openContextMenu(e, [
          { label: 'Add at playhead', disabled: !canPlace, onClick: () => placeAsset(a.name) },
          { label: 'Add to Media Pool only', disabled: !canPlace, onClick: addToPool },
          '-',
          { label: 'Copy name', onClick: () => navigator.clipboard?.writeText(a.name).then(() => toast(`Copied "${a.name}"`)) },
          { label: 'Remove from asset library', onClick: () => removeAsset(a.name) },
        ])
      }
    >
      <Thumb kind={a.kind} src={a.missing ? undefined : assetFileUrl(a, true)} duration={a.duration}>
        {a.kind === 'audio' && (
          <button
            className={`asset-play ${playing ? 'on' : ''}`}
            title={playing ? 'Stop preview' : 'Preview'}
            onClick={(e) => {
              e.stopPropagation();
              onPreview();
            }}
            onDoubleClick={(e) => e.stopPropagation()}
          >
            <Icon name={playing ? 'stop' : 'play'} size={14} />
          </button>
        )}
      </Thumb>
      <div className="lib-name">{a.name}</div>
    </div>
  );
}

function AssetDetails({ asset: a, onRenamed, onClose }: { asset: LibraryAsset; onRenamed: (name: string) => void; onClose: () => void }) {
  const canPlace = useCanPlace(a);
  const savedTags = a.tags.join(', ');
  const [name, setName] = useState(a.name);
  const [tags, setTags] = useState(savedTags);
  const [description, setDescription] = useState(a.description);

  const rename = async () => {
    const renamed = name.trim() && name.trim() !== a.name ? await updateAsset(a.name, { name }) : null;
    if (renamed) onRenamed(renamed.name);
    else setName(a.name);
  };
  const blurOnEnter = (e: KeyboardEvent<HTMLInputElement>) => e.key === 'Enter' && e.currentTarget.blur();

  return (
    <div className="asset-details">
      <div className="row" style={{ marginBottom: 6 }}>
        <span className="type-chip">{a.kind}</span>
        <span style={{ fontSize: 11, color: 'var(--muted)' }}>
          {a.width && `${a.width}×${a.height}`} {durLabel(a.duration)}
        </span>
        <span className="spacer" />
        <button className="icon-btn sm" onClick={onClose} title="Close">
          <Icon name="close" size={11} />
        </button>
      </div>
      <label>Name</label>
      <input className="input mono" value={name} onChange={(e) => setName(e.target.value)} onBlur={rename} onKeyDown={blurOnEnter} spellCheck={false} />
      <label>Tags</label>
      <input className="input" value={tags} placeholder="sfx, boom, meme" onChange={(e) => setTags(e.target.value)} onBlur={() => tags !== savedTags && updateAsset(a.name, { tags })} onKeyDown={blurOnEnter} />
      <label>Description</label>
      <textarea className="input" rows={2} value={description} placeholder="What is it? When is it useful?" onChange={(e) => setDescription(e.target.value)} onBlur={() => description !== a.description && updateAsset(a.name, { description })} />
      <div className="file" title={a.file}>
        {a.missing && <b style={{ color: 'var(--red)' }}>missing · </b>}
        {a.file}
      </div>
      <div className="row" style={{ justifyContent: 'flex-end', gap: 6, marginTop: 6 }}>
        <button className="btn" onClick={() => removeAsset(a.name)} title="Remove from the asset library">
          <Icon name="trash" size={13} />
        </button>
        <button className="btn primary" disabled={!canPlace} onClick={() => placeAsset(a.name)}>
          <Icon name="plus" size={13} /> Add at playhead
        </button>
      </div>
    </div>
  );
}
