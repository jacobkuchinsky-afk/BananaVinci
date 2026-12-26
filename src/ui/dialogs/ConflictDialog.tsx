import type { Project } from '../../format/schema';
import { editor, replaceFromDisk } from '../../state/store';
import { save } from '../../state/sync';
import { Modal } from './Modal';

/** Someone else saved the project file while there were unsaved edits here. */
export function ConflictDialog({ theirs }: { theirs: Project }) {
  const dismiss = () => editor.set({ conflict: null });
  const keepMine = () => {
    dismiss();
    save();
  };
  return (
    <Modal
      title="Project file changed on disk"
      onClose={dismiss}
      foot={
        <>
          <button className="btn" onClick={keepMine}>
            Keep mine (overwrite file)
          </button>
          <button className="btn primary" onClick={() => replaceFromDisk(theirs)}>
            Load disk version
          </button>
        </>
      }
    >
      <div>
        The <code>.banana</code> file was changed outside the editor (for example by an AI) while you had unsaved edits.
      </div>
      <div className="hint">You can undo loading the disk version to get your edits back.</div>
    </Modal>
  );
}
