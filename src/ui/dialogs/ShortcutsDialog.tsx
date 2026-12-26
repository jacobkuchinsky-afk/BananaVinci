import { Fragment } from 'react';
import { COMMANDS, GESTURES, showKeys } from '../commands';
import { Modal } from './Modal';

const rows = [
  ...Object.values(COMMANDS).flatMap(({ group, label, keys }) => (keys ? [{ group, label, keys: keys[0] }] : [])),
  ...GESTURES,
];
const groups = [...new Set(rows.map((r) => r.group))];

export function ShortcutsDialog() {
  return (
    <Modal title="Keyboard Shortcuts" wide>
      <div className="shortcuts">
        {groups.map((group) => (
          <Fragment key={group}>
            <h5>{group}</h5>
            {rows
              .filter((r) => r.group === group)
              .map(({ label, keys }) => (
                <div className="k" key={label}>
                  <span>{label}</span>
                  <kbd>{showKeys(keys)}</kbd>
                </div>
              ))}
          </Fragment>
        ))}
      </div>
    </Modal>
  );
}
