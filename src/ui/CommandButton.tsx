import { useEditor } from '../state/store';
import { COMMANDS, tip, type CommandId } from './commands';
import { Icon, type IconName } from './icons';

/** An icon button for a command: it runs it, lights up while it is on, and greys out when it can't be used. */
export function CommandButton({ id, icon, size = 15, more, className = '' }: { id: CommandId; icon: IconName; size?: number; /** extra line in the tooltip */ more?: string; className?: string }) {
  const command = COMMANDS[id];
  const on = useEditor((s) => !!command.on?.(s));
  const enabled = useEditor((s) => command.enabled?.(s) ?? true);
  return (
    <button className={`icon-btn ${on ? 'active' : ''} ${className}`} title={tip(id, more)} disabled={!enabled} onClick={command.run}>
      <Icon name={icon} size={size} />
    </button>
  );
}
