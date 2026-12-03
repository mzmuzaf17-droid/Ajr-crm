'use client';

import { createContext, useContext } from 'react';
import { createPortal } from 'react-dom';

export const WorkspaceToolbarTarget = createContext<HTMLDivElement | null>(null);

/** Keep route-specific controls with the app bar, with an inline fallback before it mounts. */
export function WorkspaceToolbar({ children }: { children: React.ReactNode }) {
  const target = useContext(WorkspaceToolbarTarget);
  return target ? createPortal(children, target) : children;
}
