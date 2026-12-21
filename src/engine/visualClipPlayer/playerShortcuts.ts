import { useEffect, useRef } from 'react';
import { isTypingTarget } from '@core/shared/keyboardTargets';

// The parts of a keyboard event the shortcut tables read, so a table can be tested with plain objects.
export interface KeyLike {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  target: EventTarget | null;
  defaultPrevented: boolean;
}

export type PlayerCommand = 'togglePlay' | 'previous' | 'next';

// A focused button turns Space into its own click. Taking Space as well would toggle twice, so the button wins.
export const isButtonTarget = (target: EventTarget | null): boolean => (target as HTMLElement | null)?.tagName === 'BUTTON';

// Keys that something else already handled, that carry a modifier meant for the browser, or that belong to a field are not ours.
export const isForeignKey = (event: KeyLike): boolean => event.defaultPrevented || event.altKey || isTypingTarget(event.target);

const ARROW_COMMANDS: Record<string, PlayerCommand | undefined> = { ArrowLeft: 'previous', ArrowRight: 'next' };

// The lesson player: Space plays and pauses, the arrows skip between narrations.
export function playerCommandFor(event: KeyLike): PlayerCommand | null {
  if (isForeignKey(event) || event.ctrlKey || event.metaKey || event.shiftKey) return null;
  if (event.key === ' ') return isButtonTarget(event.target) ? null : 'togglePlay';
  return ARROW_COMMANDS[event.key] ?? null;
}

// One document-level keydown listener that turns keys into commands and runs the matching handler. A key with no handler
// is left alone. Handlers are read from a ref, so they are always current without re-adding the listener, and the
// listener is removed when the owner unmounts or is disabled.
export function useKeyCommands<Command extends string>(resolve: (event: KeyLike) => Command | null, handlers: Partial<Record<Command, () => void>>, enabled: boolean): void {
  const latest = useRef(handlers);
  useEffect(() => {
    latest.current = handlers;
  });
  useEffect(() => {
    if (!enabled) return undefined;
    const onKey = (event: KeyboardEvent) => {
      const command = resolve(event);
      const handler = command ? latest.current[command] : undefined;
      if (!handler) return;
      // Prevented, so the page does not scroll on Space and no second listener acts on the same key.
      event.preventDefault();
      handler();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [enabled, resolve]);
}

export const usePlayerShortcuts = (handlers: Partial<Record<PlayerCommand, () => void>>, enabled: boolean): void => useKeyCommands(playerCommandFor, handlers, enabled);
