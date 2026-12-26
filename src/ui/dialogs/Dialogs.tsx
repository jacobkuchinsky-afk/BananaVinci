import { useEditor } from '../../state/store';
import { ConflictDialog } from './ConflictDialog';
import { ExportDialog } from './ExportDialog';
import { NameDialog } from './NameDialog';
import { ProjectsDialog } from './ProjectsDialog';
import { ShortcutsDialog } from './ShortcutsDialog';

/** Shows the dialog named by `editor.get().dialog`. */
export function Dialogs() {
  const dialog = useEditor((s) => s.dialog);
  const conflict = useEditor((s) => s.conflict);
  return (
    <>
      {dialog === 'export' && <ExportDialog />}
      {dialog === 'projects' && <ProjectsDialog />}
      {(dialog === 'new' || dialog === 'saveAs') && <NameDialog key={dialog} mode={dialog} />}
      {dialog === 'shortcuts' && <ShortcutsDialog />}
      {conflict && <ConflictDialog theirs={conflict} />}
    </>
  );
}
