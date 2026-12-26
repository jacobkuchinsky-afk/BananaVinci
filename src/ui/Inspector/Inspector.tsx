// The panel on the right: the properties of what is selected (objects, a file in the media pool, or else the project).
import { useMemo } from 'react';
import { isVisual, type Project, type TimelineObject } from '../../format/schema';
import { findObject, frameDur } from '../../format/timeline';
import { useEditor } from '../../state/store';
import { useSlowPlayhead } from '../hooks';
import { Icon } from '../icons';
import { OBJECT_ICON, objectLabel } from '../labels';
import { AnimationSection } from './AnimationSection';
import { bindFields } from './bindFields';
import { EffectsSection } from './EffectsSection';
import { Section, TextField } from './fields';
import { LibraryInspector } from './LibraryInspector';
import { ProjectInspector } from './ProjectInspector';
import { AdjustmentSection, AudioSection, FadesSection, GroupSection, PictureSections, ShapeSection, TextSections, TransformSection } from './sections';
import { TimingSection } from './TimingSection';

export function Inspector() {
  const project = useEditor((s) => s.project);
  const selection = useEditor((s) => s.selection);
  const media = useEditor((s) => s.project.library.find((l) => l.id === s.selectedLibrary));
  const objects = useMemo(() => selection.flatMap((id) => findObject(project, id)?.obj ?? []), [selection, project]);
  return (
    <div className="panel">
      <div className="panel-head">
        <Icon name="adjust" size={13} /> Inspector
      </div>
      <div className="panel-body">
        {objects.length ? <ObjectInspector objects={objects} project={project} /> : media ? <LibraryInspector item={media} project={project} /> : <ProjectInspector project={project} />}
      </div>
    </div>
  );
}

/** Shows the first selected object. Edits go to every selected object of the same type. */
function ObjectInspector({ objects, project }: { objects: TimelineObject[]; project: Project }) {
  const playhead = useSlowPlayhead();
  const o = objects[0];
  const ids = objects.filter((x) => x.type === o.type).map((x) => x.id);
  const fields = bindFields(o, ids, playhead);
  return (
    <>
      <div className="insp-title">
        <Icon name={OBJECT_ICON[o.type]} size={15} />
        <span className="type-chip">{o.type}</span>
        <span className="name">{objectLabel(o)}</span>
        <span className="id" title="Object id in the .banana file">
          {o.id}
        </span>
      </div>
      {objects.length > 1 && (
        <div className="multi-banner">
          {objects.length} objects selected: {ids.length < objects.length ? `editing the ${ids.length} ${o.type} object(s)` : 'edits apply to all'}
        </div>
      )}

      <AnimationSection o={o} />
      <TimingSection o={o} ids={ids} project={project} />
      {isVisual(o) && <TransformSection o={o} fields={fields} />}
      {(o.type === 'video' || o.type === 'image') && <PictureSections o={o} fields={fields} />}
      {(o.type === 'video' || o.type === 'audio') && <AudioSection o={o} fields={fields} media={project.library.find((l) => l.id === o.source)} />}
      {o.type === 'text' && <TextSections o={o} fields={fields} library={project.library} />}
      {o.type === 'shape' && <ShapeSection o={o} fields={fields} />}
      {o.type === 'group' && <GroupSection o={o} fields={fields} />}
      {o.type === 'adjustment' && <AdjustmentSection o={o} fields={fields} />}
      <FadesSection o={o} fields={fields} frame={frameDur(project)} />
      {o.type !== 'audio' && <EffectsSection o={o} ids={ids} fields={fields} />}
      <Section title="Note" defaultOpen={false}>
        <TextField label="Note" value={o.note} onChange={fields.plain('note').onChange} multiline placeholder="Saved in the file: handy for instructions to and from an AI" />
      </Section>
    </>
  );
}
