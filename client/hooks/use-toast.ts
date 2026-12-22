import type { ReactNode } from "react";
import { toast as sonner } from "sonner";

interface ToastOptions {
  title?: ReactNode;
  description?: ReactNode;
  variant?: "default" | "destructive";
}

/**
 * The app mounts a single toaster (Sonner). This keeps the older
 * `toast({ title, description, variant })` call shape working on top of it.
 */
export function toast({ title, description, variant }: ToastOptions) {
  const show = variant === "destructive" ? sonner.error : sonner.success;
  return show(title ?? description, title ? { description } : undefined);
}

export function useToast() {
  return { toast };
}
