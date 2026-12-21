import { createContext } from 'react';

/**
 * The element at the end of a RightDock panel header (Figma PanelHeader: title, then icon actions).
 * A panel body whose actions need its own state (the AI chat's Clear chat) portals them into it.
 */
export const DockActionsSlot = createContext<HTMLElement | null>(null);
