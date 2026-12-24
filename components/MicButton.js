import { MicIcon, PencilLineIcon, SquareIcon } from "lucide-react";
import { cn } from "@/lib/utils";

// The state is told by the word and the shape. The colour only repeats it.
const LOOK = {
  off: ["Speak", MicIcon, "border-primary bg-primary text-primary-foreground"],
  starting: ["Starting", MicIcon, "border-input bg-card text-muted-foreground"],
  listening: ["Listening", SquareIcon, "border-brand bg-brand text-card"],
  writing: ["Writing", PencilLineIcon, "border-input bg-muted text-foreground"],
};

// `quiet` is for the final bill, where Save is the button that matters.
export default function MicButton({ status, gesture, micProps, disabled, quiet }) {
  const [word, Icon, colours] = LOOK[status];
  return (
    <button
      type="button"
      {...micProps}
      disabled={disabled}
      aria-keyshortcuts="F2"
      className={cn(
        "flex min-h-14 w-22 max-w-full shrink-0 cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border text-sm leading-4 font-medium transition-colors duration-150 outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30 disabled:opacity-50",
        quiet && status === "off" ? "border-control bg-card" : colours,
      )}
    >
      <Icon className={cn("size-6", status === "listening" && "size-5 fill-current")} aria-hidden="true" />
      <span className="flex items-baseline gap-1.5">
        {word}
        {status === "off" && <kbd className="font-sans text-xs opacity-70 max-md:hidden pointer-coarse:hidden" aria-hidden="true">F2</kbd>}
      </span>
      {gesture === "hold" && <span className="sr-only">. Let go to add the item.</span>}
      {status === "listening" && gesture === "tap" && <span className="sr-only">. Press to finish.</span>}
    </button>
  );
}
