"use client";
import { createContext, useContext, type ReactNode } from "react";
import { createPortal } from "react-dom";

/** The place in the office top bar where the open page shows its buttons. */
export const PageActionsSlot = createContext<HTMLElement | null>(null);

/** Puts a page's main buttons in the top bar instead of a page heading. */
export function PageActions({ children }: { children: ReactNode }) {
  const slot = useContext(PageActionsSlot);
  return slot ? createPortal(children, slot) : null;
}
