import { fontFamily } from '../../format/fonts';
import type { LibraryItem, Project } from '../../format/schema';
import { removeLibraryItem } from '../../state/library';
import { thumbUrl } from '../../state/mediaUrls';
import { Icon } from '../icons';
import { MEDIA_ICON } from '../labels';
import { durLabel } from '../time';
import { Field, Section } from './fields';

/** Shown when a file in the media pool is selected. */
export function LibraryInspector({ item, project }: { item: LibraryItem; project: Project }) {
  const uses = project.tracks.flatMap((t) => t.objects).filter((o) => 'source' in o && o.source === item.id).length;
  return (
    <>
      <div className="insp-title">
        <Icon name={MEDIA_ICON[item.kind]} size={15} />
        <span className="type-chip">{item.kind}</span>
        <span className="name">{item.id}</span>
      </div>
      {item.kind === 'font' && (
        <div style={{ padding: 12, fontFamily: `${fontFamily(item.id)}, sans-serif`, fontSize: 30, lineHeight: 1.25, color: 'var(--text)' }}>
          The quick brown fox
          <div style={{ fontSize: 16, color: 'var(--text-2)', marginTop: 6 }}>Use it on a text object as font: {fontFamily(item.id)}, sans-serif</div>
        </div>
      )}
      {(item.kind === 'image' || item.kind === 'video') && (
        <div style={{ padding: 12 }}>
          <img src={thumbUrl(item)} style={{ width: '100%', borderRadius: 4, background: '#000', maxHeight: 200, objectFit: 'contain' }} />
        </div>
      )}
      <Section title="Media">
        <Field label="Library id">
          <span className="code">{item.id}</span>
        </Field>
        <Field label="File">
          <span className="code" style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {item.file}
          </span>
        </Field>
        {item.width && (
          <Field label="Resolution">
            {item.width} × {item.height}
          </Field>
        )}
        {item.duration !== undefined && (
          <Field label="Duration">
            {durLabel(item.duration)} ({item.duration}s)
          </Field>
        )}
        {item.kind === 'video' && <Field label="Has audio">{item.hasAudio ? 'yes' : 'no'}</Field>}
        {item.asset && (
          <Field label="From asset">
            <span className="code">{item.asset}</span>
          </Field>
        )}
        <Field label="Used">{uses} time(s) on the timeline</Field>
        <div className="row" style={{ justifyContent: 'flex-end', marginTop: 6 }}>
          <button className="btn" onClick={() => removeLibraryItem(item.id)}>
            <Icon name="trash" size={13} /> Remove from library
          </button>
        </div>
      </Section>
      <div className="hint" style={{ padding: 12 }}>
        Drag onto the timeline, or double-click to add at the playhead. In the .banana file, objects reference this item with <code>source: {item.id}</code>.
      </div>
    </>
  );
}
