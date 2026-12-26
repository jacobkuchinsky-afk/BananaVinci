import type { ReactNode } from 'react';
import { editor } from '../../state/store';
import { Icon } from '../icons';

export const closeDialog = () => editor.set({ dialog: null });

export function Modal({ title, children, foot, wide, onClose = closeDialog }: { title: string; children: ReactNode; foot?: ReactNode; wide?: boolean; onClose?: () => void }) {
  return (
    <div className="modal-bg" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${wide ? 'wide' : ''}`} role="dialog" aria-label={title}>
        <div className="modal-head">
          {title}
          <span className="spacer" />
          <button className="icon-btn sm" onClick={onClose} title="Close">
            <Icon name="close" size={13} />
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {foot && <div className="modal-foot">{foot}</div>}
      </div>
    </div>
  );
}
