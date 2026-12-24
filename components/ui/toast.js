"use client";

import { Toast as ToastPrimitive } from "@base-ui/react/toast";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const manager = ToastPrimitive.createToastManager();

// Shown over the top bar, and read out by screen readers. `action` is one button: { label, onClick }.
// It replaces an older one, except that plain news lets an Undo come back if it still has time left.
// Gives an id for closeToasts.
export function toast(title, { action, timeout = 3000 } = {}) {
  if (action) manager.close();
  return manager.add({
    title,
    timeout,
    actionProps: action && {
      children: action.label,
      onClick() {
        manager.close();
        action.onClick();
      },
    },
  });
}

export const closeToasts = (id) => manager.close(id);

function Toasts() {
  return ToastPrimitive.useToastManager().toasts.map((item) => (
    <ToastPrimitive.Root
      key={item.id}
      toast={item}
      swipeDirection="up"
      className="absolute inset-x-0 top-0 flex min-h-12 items-center justify-between gap-3 rounded-lg border border-foreground bg-popover py-0.5 pr-1.5 pl-4 text-sm text-popover-foreground shadow-xs transition-opacity duration-150 data-ending-style:opacity-0 data-limited:hidden data-starting-style:opacity-0"
    >
      <ToastPrimitive.Title className="min-w-0 py-0.5 font-medium wrap-anywhere" render={<p />} />
      <ToastPrimitive.Action className={cn(buttonVariants({ variant: "outline" }), "max-md:h-11 pointer-coarse:h-11")} />
    </ToastPrimitive.Root>
  ));
}

// Takes no height. The toast is fixed over the top bar, clear of a phone's notch, where up to two lines cover
// nothing of the page. With no left or right of its own it stays centred over this box, so over the page's
// content rather than the menu beside it.
export function Toaster({ className }) {
  return (
    <div className={cn("flex h-0 justify-center print:hidden", className)}>
      <ToastPrimitive.Provider toastManager={manager} limit={1}>
        <ToastPrimitive.Viewport className="fixed top-[max(0.25rem,env(safe-area-inset-top))] z-40 w-[min(28rem,calc(100vw-2rem))] outline-none">
          <Toasts />
        </ToastPrimitive.Viewport>
      </ToastPrimitive.Provider>
    </div>
  );
}
