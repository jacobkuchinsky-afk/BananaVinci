// Media that someone (usually an AI editing a project) asked for. Each open request is a box: drop, paste or pick a file,
// and it joins the asset library under the requested name.
import { useEffect, useRef, useState } from 'react';
import type { AssetRequest } from '../../format/assets';
import { assetFileUrl, useAssets } from '../../state/assets';
import { deleteRequest, fulfilRequest, setRemoveBackground, useRequests } from '../../state/requests';
import { fileOrUrl, isPasteTarget, pasteFromClipboard, setPasteTarget, useIsPasteTarget } from '../assetPaste';
import { Modal } from '../dialogs/Modal';
import { Icon } from '../icons';
import { MEDIA_ICON } from '../labels';
import { EmptyDrop, useFilePicker } from './parts';

const A_FILE = { image: 'an image', audio: 'an audio file', video: 'a video file' };

export function AssetRequests({ big = false }: { big?: boolean }) {
  const { requests, loaded, error, busy } = useRequests();
  const [showDone, setShowDone] = useState(false);
  const [bigView, setBigView] = useState(false);
  const open = requests.filter((r) => r.status === 'open');
  const done = requests.filter((r) => r.status === 'done');

  return (
    <div className={`requests ${big ? 'big' : ''}`}>
      <div className="req-head">
        <div className="hint">
          Media asked for in a project. <b>Copy</b> any image (right-click → Copy image, or a screenshot), <b>hover</b> a box and press <b>Ctrl+V</b>. Or drop a file or an image from another tab onto it.
        </div>
        {!big && open.length > 0 && (
          <button className="btn" onClick={() => setBigView(true)} title="Show all requests as a large grid">
            <Icon name="fit" size={12} /> Open big view
          </button>
        )}
      </div>
      {bigView && (
        <Modal title={`Asset requests · ${open.length} open`} wide onClose={() => setBigView(false)}>
          <AssetRequests big />
        </Modal>
      )}
      {error && (
        <div className="voice-error" style={{ margin: 10, whiteSpace: 'pre-wrap' }}>
          {error}
        </div>
      )}
      {loaded && !open.length && !error && (
        <EmptyDrop
          title="No open requests"
          hint={
            <>
              Add one with <code>npm run asset -- request &lt;name&gt;</code> or in <code>assets/requests.yaml</code>
            </>
          }
        />
      )}
      <div className="req-grid">
        {open.map((r) => (
          <RequestBox key={r.name} request={r} busy={!!busy[r.name]} />
        ))}
      </div>
      {done.length > 0 && (
        <button className="lib-section req-done-toggle" onClick={() => setShowDone(!showDone)}>
          <Icon name="chevron" size={11} style={{ transform: showDone ? '' : 'rotate(-90deg)' }} /> Fulfilled · {done.length}
        </button>
      )}
      {showDone && (
        <div className="req-grid">
          {done.map((r) => (
            <DoneBox key={r.name} request={r} />
          ))}
        </div>
      )}
    </div>
  );
}

function RequestBox({ request: r, busy }: { request: AssetRequest; busy: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const [over, setOver] = useState(false);
  const target = useIsPasteTarget(r.name);
  const fulfil = (media: File | string | null | undefined) => media && fulfilRequest(r.name, media);
  const picker = useFilePicker(([file]) => fulfil(file), false);

  /** Pastes go to the box under the mouse, or else to the focused one. */
  const release = () => {
    const el = box.current;
    if (isPasteTarget(r.name) && !el?.matches(':hover') && document.activeElement !== el) setPasteTarget(null);
  };
  useEffect(() => () => void (isPasteTarget(r.name) && setPasteTarget(null)), [r.name]);

  return (
    <div
      ref={box}
      className={`req-box ${over ? 'over' : ''} ${busy ? 'busy' : ''} ${target ? 'target' : ''}`}
      tabIndex={0}
      title="Drop a file here, or hover and paste (Ctrl+V)"
      onPointerEnter={() => setPasteTarget(r.name)}
      onPointerLeave={release}
      onFocus={() => setPasteTarget(r.name)}
      onBlur={release}
      onDragOver={(e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        fulfil(fileOrUrl(e.dataTransfer));
      }}
    >
      <div className="req-drop">
        {busy ? <div className="spinner" /> : <Icon name={MEDIA_ICON[r.kind]} size={22} />}
        <span>{busy ? (r.removeBackground ? 'Removing background…' : 'Adding…') : over ? 'Drop it!' : target ? 'Ctrl+V to paste here' : `Drop or paste ${A_FILE[r.kind]}`}</span>
      </div>
      <div className="req-name">{r.name}</div>
      {r.description && <div className="req-desc">{r.description}</div>}
      {r.note && <div className="req-note">{r.note}</div>}
      <div className="req-meta">
        {r.project && <span className="req-chip">{r.project}</span>}
        {r.links.map((link, i) => (
          <a key={link} href={link} target="_blank" rel="noreferrer" className="req-link" title={link}>
            link {r.links.length > 1 && i + 1}
          </a>
        ))}
      </div>
      <div className="req-actions">
        {r.kind === 'image' && (
          <label className="req-check" title="Cut the subject out to a transparent PNG when the image arrives">
            <input type="checkbox" checked={r.removeBackground} onChange={(e) => setRemoveBackground(r.name, e.target.checked)} /> Remove background
          </label>
        )}
        <span className="spacer" />
        <button className="icon-btn sm req-paste" title="Paste from the clipboard" onClick={() => pasteFromClipboard(r.name)}>
          Paste
        </button>
        <button className="icon-btn sm" title="Choose a file" onClick={picker.open}>
          <Icon name="folder" size={12} />
        </button>
        <button className="icon-btn sm" title="Remove this request" onClick={() => confirm(`Remove the request "${r.name}"?`) && deleteRequest(r.name)}>
          <Icon name="trash" size={12} />
        </button>
        {picker.input}
      </div>
    </div>
  );
}

function DoneBox({ request: r }: { request: AssetRequest }) {
  const asset = useAssets((s) => s.assets.find((a) => a.name === r.asset));
  return (
    <div className="req-box done">
      <div className="req-drop">{asset && asset.kind !== 'audio' ? <img src={assetFileUrl(asset, true)} /> : <Icon name={MEDIA_ICON[r.kind]} size={22} />}</div>
      <div className="req-name">✓ {r.asset ?? r.name}</div>
      <div className="req-desc">{r.description}</div>
      <div className="req-actions">
        <span className="spacer" />
        <button className="icon-btn sm" title="Remove this request (the asset stays in the library)" onClick={() => deleteRequest(r.name)}>
          <Icon name="close" size={12} />
        </button>
      </div>
    </div>
  );
}
