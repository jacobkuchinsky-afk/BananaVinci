// Menus: the items inside any menu, and the right-click menu.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { create } from 'zustand';
import { useEditor } from '../state/store';
import { COMMANDS, showKeys, type CommandId } from './commands';

/** A command by its id, a line between items ('-'), or an item that only makes sense in this one menu. */
export type MenuEntry = CommandId | '-' | { label: string; onClick?: () => void; disabled?: boolean };

export function MenuItems({ items, onPick }: { items: MenuEntry[]; onPick: () => void }) {
  const state = useEditor();
  return (
    <>
      {items.map((item, i) => {
        if (item === '-') return <div key={i} className="menu-sep" />;
        const command = typeof item === 'string' ? COMMANDS[item] : undefined;
        const { label, onClick, disabled } =
          typeof item === 'string'
            ? { label: COMMANDS[item].label, onClick: COMMANDS[item].run, disabled: COMMANDS[item].enabled?.(state) === false }
            : item;
        return (
          <button
            key={i}
            className="menu-item"
            disabled={disabled}
            onClick={() => {
              onPick();
              onClick?.();
            }}
          >
            <span>
              {label}
              {command?.on && `: ${command.on(state) ? 'On' : 'Off'}`}
            </span>
            {command?.keys && <kbd>{showKeys(command.keys[0])}</kbd>}
          </button>
        );
      })}
    </>
  );
}

// ----------------------------------------------------------------------------- right-click menu
const useContextMenu = create<{ x: number; y: number; items: MenuEntry[] } | null>(() => null);
const close = () => useContextMenu.setState(null, true);

export function openContextMenu(e: { clientX: number; clientY: number; preventDefault(): void }, items: MenuEntry[]) {
  e.preventDefault();
  useContextMenu.setState({ x: e.clientX, y: e.clientY, items }, true);
}

export function ContextMenuHost() {
  const menu = useContextMenu();
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  useLayoutEffect(() => {
    if (!menu || !ref.current) return;
    const r = ref.current.getBoundingClientRect();
    setPos({ x: Math.min(menu.x, innerWidth - r.width - 6), y: Math.min(menu.y, innerHeight - r.height - 6) });
  }, [menu]);
  useEffect(() => {
    if (!menu) return;
    const outside = (e: Event) => {
      if (!(e.target instanceof Node && ref.current?.contains(e.target))) close();
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('pointerdown', outside);
    window.addEventListener('blur', outside);
    window.addEventListener('keydown', esc);
    return () => {
      window.removeEventListener('pointerdown', outside);
      window.removeEventListener('blur', outside);
      window.removeEventListener('keydown', esc);
    };
  }, [menu]);
  if (!menu) return null;
  return (
    <div ref={ref} className="menu ctx-menu" style={{ left: pos.x, top: pos.y }} onContextMenu={(e) => e.preventDefault()}>
      <MenuItems items={menu.items} onPick={close} />
    </div>
  );
}
