// The sections of the Inspector that show an object's own properties. Each one takes the object and the bound fields.
import type { AdjustmentObject, GroupObject, ImageObject, LibraryItem, ShapeObject, TextObject, TimelineObject, VideoObject, AudioObject, VisualObject } from '../../format/schema';
import { countDeep } from '../../format/groups';
import { fontFamily } from '../../format/fonts';
import { ungroupSelected } from '../../state/actions';
import type { FieldBinding } from './bindFields';
import { ColorField, Field, NumField, PairField, Section, SegField, SelectField, TextField, ToggleField } from './fields';

interface Props<O extends TimelineObject> {
  o: O;
  fields: FieldBinding;
}

export function TransformSection({ o, fields: { plain, animated, pair } }: Props<VisualObject>) {
  const flipX = plain('transform.flipX');
  const flipY = plain('transform.flipY');
  return (
    <Section title="Transform">
      <NumField label="Zoom" min={0.01} max={20} step={0.01} slider={[0.05, 4]} precision={3} {...animated('transform.scale', 0.001)} />
      <PairField label="Position" la="X" lb="Y" {...pair('transform.x', 'transform.y')} />
      <NumField label="Rotation" step={0.5} slider={[-180, 180]} unit="°" precision={2} {...animated('transform.rotation')} />
      <NumField label="Opacity" min={0} max={1} step={0.01} slider={[0, 1]} precision={2} {...animated('transform.opacity', 0)} />
      <Field label="Flip">
        <div className="seg" style={{ flex: 1 }}>
          <button className={o.transform.flipX ? 'on' : ''} onClick={() => flipX.onChange(!flipX.value)}>
            Horizontal
          </button>
          <button className={o.transform.flipY ? 'on' : ''} onClick={() => flipY.onChange(!flipY.value)}>
            Vertical
          </button>
        </div>
      </Field>
    </Section>
  );
}

export function PictureSections({ fields: { plain, pair } }: Props<VideoObject | ImageObject>) {
  return (
    <>
      <Section title="Image">
        <SelectField
          label="Fit"
          options={[
            { value: 'contain', label: 'Fit (contain)' },
            { value: 'cover', label: 'Fill (cover)' },
            { value: 'stretch', label: 'Stretch' },
            { value: 'none', label: 'Original size' },
          ]}
          {...plain('fit')}
        />
      </Section>
      <Section title="Cropping" defaultOpen={false}>
        <PairField label="Left / Right" la="L" lb="R" {...pair('crop.left', 'crop.right', 0)} />
        <PairField label="Top / Bottom" la="T" lb="B" {...pair('crop.top', 'crop.bottom', 0)} />
        <div className="hint">Crop amounts are in source pixels.</div>
      </Section>
    </>
  );
}

export function AudioSection({ o, fields: { plain, animated }, media }: Props<VideoObject | AudioObject> & { media?: LibraryItem }) {
  return (
    <Section title="Audio">
      <NumField label="Volume" min={0} max={2} step={0.01} slider={[0, 2]} precision={2} {...animated('volume', 0)} />
      {o.type === 'video' && <ToggleField label="Mute" {...plain('muted')} />}
      {o.type === 'video' && media?.hasAudio === false && <div className="hint">This video file has no sound track.</div>}
    </Section>
  );
}

const SYSTEM_FONTS = [
  'Inter, Segoe UI, Arial, sans-serif',
  'Arial, sans-serif',
  'Impact, sans-serif',
  'Georgia, serif',
  'Times New Roman, serif',
  'Courier New, monospace',
  'Comic Sans MS, cursive',
  'Trebuchet MS, sans-serif',
  'Verdana, sans-serif',
];

export function TextSections({ o, fields: { plain, animated }, library }: Props<TextObject> & { library: LibraryItem[] }) {
  const fonts = [
    ...library.filter((l) => l.kind === 'font').map((l) => ({ value: `${fontFamily(l.id)}, sans-serif`, label: `${l.id} (project font)` })),
    ...SYSTEM_FONTS.map((f) => ({ value: f, label: f.split(',')[0] })),
  ];
  if (!fonts.some((f) => f.value === o.font)) fonts.push({ value: o.font, label: o.font });
  const bold = plain('bold');
  const italic = plain('italic');
  const align = plain('align');
  const shadowX = plain('shadow.x');
  const shadowY = plain('shadow.y');
  return (
    <>
      <Section title="Text">
        <TextField label="Text" value={o.text} onChange={plain('text').onChange} multiline />
        <Field label="Font">
          <select className="input" value={o.font} onChange={(e) => plain('font').onChange(e.target.value)}>
            {fonts.map((f) => (
              <option key={f.value} value={f.value} style={{ fontFamily: f.value }}>
                {f.label}
              </option>
            ))}
          </select>
        </Field>
        <NumField label="Size" min={1} max={2000} slider={[8, 400]} unit="px" precision={1} {...animated('size', 1)} />
        <ColorField label="Color" {...plain('color')} />
        <Field label="Style">
          <div className="seg" style={{ flex: 1 }}>
            <button className={o.bold ? 'on' : ''} onClick={() => bold.onChange(!o.bold)} style={{ fontWeight: 700 }}>
              B
            </button>
            <button className={o.italic ? 'on' : ''} onClick={() => italic.onChange(!o.italic)} style={{ fontStyle: 'italic' }}>
              I
            </button>
          </div>
          <div className="seg" style={{ flex: 1.6 }}>
            {(['left', 'center', 'right'] as const).map((a) => (
              <button key={a} className={o.align === a ? 'on' : ''} onClick={() => align.onChange(a)}>
                {a[0].toUpperCase() + a.slice(1)}
              </button>
            ))}
          </div>
        </Field>
        <NumField label="Line height" min={0.5} max={4} step={0.05} unit="×" precision={2} {...plain('lineHeight')} />
        <NumField label="Letter spacing" min={-50} max={200} step={0.5} unit="px" precision={1} {...animated('letterSpacing')} />
      </Section>
      <Section title="Text Style" defaultOpen={false}>
        <ColorField label="Outline" {...plain('outline.color')} />
        <NumField label="Outline width" min={0} max={60} step={0.5} slider={[0, 30]} unit="px" precision={1} {...plain('outline.width')} />
        <ColorField label="Background" {...plain('background.color')} />
        <NumField label="Padding" min={0} max={400} unit="px" precision={0} {...plain('background.padding')} />
        <NumField label="Corner radius" min={0} max={400} unit="px" precision={0} {...plain('background.radius')} />
        <ColorField label="Shadow" {...plain('shadow.color')} />
        <NumField label="Shadow blur" min={0} max={200} unit="px" precision={0} {...plain('shadow.blur')} />
        <PairField label="Shadow offset" la="X" lb="Y" a={shadowX.value} b={shadowY.value} onA={shadowX.onChange} onB={shadowY.onChange} def={[shadowX.def, shadowY.def]} />
      </Section>
    </>
  );
}

export function ShapeSection({ o, fields: { plain, pair } }: Props<ShapeObject>) {
  return (
    <Section title="Shape">
      <SegField
        label="Shape"
        options={[
          { value: 'rect', label: 'Rectangle' },
          { value: 'ellipse', label: 'Ellipse' },
          { value: 'solid', label: 'Solid' },
        ]}
        {...plain('shape')}
      />
      {o.shape !== 'solid' && <PairField label="Size" la="W" lb="H" {...pair('width', 'height', 1)} />}
      <ColorField label="Fill" {...plain('fill')} />
      {o.shape !== 'solid' && (
        <>
          <ColorField label="Stroke" {...plain('stroke')} />
          <NumField label="Stroke width" min={0} max={200} slider={[0, 40]} unit="px" precision={1} {...plain('strokeWidth')} />
        </>
      )}
      {o.shape === 'rect' && <NumField label="Corner radius" min={0} max={2000} slider={[0, 200]} unit="px" precision={0} {...plain('cornerRadius')} />}
    </Section>
  );
}

export function GroupSection({ o, fields: { plain } }: Props<GroupObject>) {
  return (
    <Section title="Group">
      <NumField label="Sound volume" min={0} max={2} step={0.01} slider={[0, 2]} precision={2} {...plain('volume')} />
      <div className="hint">
        {countDeep(o)} objects inside. Moving, trimming or animating the group moves all of them; this volume scales every sound inside.
      </div>
      <button className="btn" onClick={ungroupSelected} title="Put the objects back on the timeline">
        Ungroup
      </button>
    </Section>
  );
}

export function AdjustmentSection({ fields: { animated } }: Props<AdjustmentObject>) {
  return (
    <Section title="Adjustment Layer">
      <NumField label="Mix" min={0} max={1} step={0.01} slider={[0, 1]} precision={2} {...animated('opacity', 0)} />
      <div className="hint">Effects below are applied to every layer underneath this one while it is active.</div>
    </Section>
  );
}

export function FadesSection({ o, fields: { plain }, frame }: Props<TimelineObject> & { /** length of a frame in seconds */ frame: number }) {
  return (
    <Section title="Fades">
      <NumField label="Fade in" min={0} max={o.duration} step={frame} unit="s" precision={3} {...plain('fadeIn')} />
      <NumField label="Fade out" min={0} max={o.duration} step={frame} unit="s" precision={3} {...plain('fadeOut')} />
      <SegField
        label="Curve"
        value={o.fadeCurve ?? 'linear'}
        def="linear"
        options={[
          { value: 'linear', label: 'Linear' },
          { value: 'equalPower', label: 'Equal power' },
        ]}
        onChange={(v) => plain('fadeCurve').onChange(v === 'linear' ? undefined : v)}
      />
      <div className="hint">Equal power keeps the loudness steady when two clips crossfade (linear dips in the middle).</div>
    </Section>
  );
}
