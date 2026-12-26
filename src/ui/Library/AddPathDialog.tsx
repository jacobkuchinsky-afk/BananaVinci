import { useState } from 'react';
import { addAssetPaths } from '../../state/assets';
import { Modal } from '../dialogs/Modal';

/** Add files or folders to the asset library by their path on this computer. */
export function AddPathDialog({ onClose }: { onClose: () => void }) {
  const [text, setText] = useState('');
  const [link, setLink] = useState(true);
  const [tags, setTags] = useState('');
  const [busy, setBusy] = useState(false);
  const paths = text
    .split('\n')
    .map((line) => line.trim().replace(/^"(.*)"$/, '$1')) // "Copy as path" on Windows adds quotes
    .filter(Boolean);
  const submit = async () => {
    if (!paths.length || busy) return;
    setBusy(true);
    const added = await addAssetPaths(paths, { link, tags: tags.split(',') });
    setBusy(false);
    if (added) onClose();
  };
  return (
    <Modal
      title="Add to the asset library"
      onClose={onClose}
      foot={
        <>
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          <button className="btn primary" disabled={busy || !paths.length} onClick={submit}>
            {busy ? 'Adding…' : link ? 'Link' : 'Copy in'}
          </button>
        </>
      }
    >
      <div className="form-col">
        <label>File or folder path (one per line)</label>
        <textarea
          className="input mono"
          rows={3}
          autoFocus
          placeholder="/path/to/a/folder"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && (e.ctrlKey || e.metaKey) && submit()}
        />
        <label className="radio">
          <input type="radio" checked={link} onChange={() => setLink(true)} />
          <span>
            <b>Link</b>: files stay where they are. New files you drop into a linked folder join the library automatically.
          </span>
        </label>
        <label className="radio">
          <input type="radio" checked={!link} onChange={() => setLink(false)} />
          <span>
            <b>Copy in</b>: copy the files into BananaVinci's <code>assets/</code> folder (a one-time import).
          </span>
        </label>
        <label>Tags for everything added (optional)</label>
        <input className="input" placeholder="sfx, memes" value={tags} onChange={(e) => setTags(e.target.value)} />
      </div>
    </Modal>
  );
}
