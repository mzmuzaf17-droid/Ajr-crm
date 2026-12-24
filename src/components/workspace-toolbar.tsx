'use client';

import { createContext, useContext } from 'react';
import { createPortal } from 'react-dom';

export const WorkspaceToolbarTarget = createContext<HTMLDivElement | null>(null);

/** Route-specific controls live in the app bar. Before it mounts they are kept hidden, so the page does not jump. */
export function WorkspaceToolbar({ children }: { children: React.ReactNode }) {
  const target = useContext(WorkspaceToolbarTarget);
  return target ? createPortal(children, target) : <div className="hidden">{children}</div>;
}
