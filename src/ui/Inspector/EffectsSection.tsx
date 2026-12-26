import { EFFECTS, EFFECT_TYPES, type EffectType } from '../../format/effects';
import type { Effect, TimelineObject } from '../../format/schema';
import { editObjects } from '../../state/store';
import { Icon } from '../icons';
import type { FieldBinding } from './bindFields';
import { NumField, Section, Toggle } from './fields';

export function EffectsSection({ o, ids, fields }: { o: Exclude<TimelineObject, { type: 'audio' }>; ids: string[]; fields: FieldBinding }) {
  const edit = (fn: (effects: Effect[]) => void) =>
    editObjects(ids, (x) => {
      if ('effects' in x) fn(x.effects);
    });
  const add = (type: EffectType) => edit((list) => list.push({ type, amount: EFFECTS[type].amount, enabled: true }));
  return (
    <Section
      title="Effects"
      right={
        <select className="input" style={{ width: 118, height: 22 }} value="" onChange={(e) => add(e.target.value as EffectType)}>
          <option value="" disabled hidden>
            + Add effect
          </option>
          {EFFECT_TYPES.map((type) => (
            <option key={type}>{type}</option>
          ))}
        </select>
      }
    >
      {!o.effects.length && <div className="hint">No effects. Use “+ Add effect” to add brightness, blur, hue and more.</div>}
      {o.effects.map(({ type, enabled }, i) => {
        const { amount, min, max, step, unit } = EFFECTS[type];
        return (
          <div className="effect-card" key={i}>
            <div className="head">
              <Toggle value={enabled} onChange={(on) => edit((list) => list[i] && (list[i].enabled = on))} title="Enable / disable" />
              {type}
              <span className="spacer" />
              <button className="icon-btn sm" title="Move up" disabled={i === 0} onClick={() => edit((list) => list.splice(i - 1, 0, ...list.splice(i, 1)))}>
                <Icon name="chevron" size={11} style={{ transform: 'rotate(180deg)' }} />
              </button>
              <button className="icon-btn sm" title="Remove effect" onClick={() => edit((list) => list.splice(i, 1))}>
                <Icon name="trash" size={12} />
              </button>
            </div>
            <NumField label="Amount" min={min} max={max} step={step} slider={[min, max]} unit={unit} precision={2} {...fields.animated(`effects.${i}.amount`)} def={amount} />
          </div>
        );
      })}
    </Section>
  );
}
