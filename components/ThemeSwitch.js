"use client";

import { MonitorIcon, MoonIcon, SunIcon } from "lucide-react";
import { useTheme } from "next-themes";
import { useId, useSyncExternalStore } from "react";
import { cn } from "@/lib/utils";

const options = [["light", "Light", SunIcon], ["dark", "Dark", MoonIcon], ["system", "System", MonitorIcon]];

export default function ThemeSwitch({ className }) {
  const { theme, setTheme } = useTheme();
  // The choice lives in this browser, so the server renders none of them as chosen.
  const mounted = useSyncExternalStore(() => () => {}, () => true, () => false);
  const name = useId();
  return (
    <fieldset className={cn("flex rounded-md border bg-muted p-0.5", className)}>
      <legend className="sr-only">Theme</legend>
      {options.map(([value, label, Icon]) => (
        <label
          key={value}
          title={label}
          className="grid min-h-7 flex-1 cursor-pointer place-items-center rounded-sm border border-transparent text-muted-foreground transition-colors duration-150 hover:text-foreground has-checked:border-border has-checked:bg-card has-checked:text-foreground has-focus-visible:ring-3 has-focus-visible:ring-ring/30 max-md:min-h-10"
        >
          <input
            type="radio"
            name={name}
            value={value}
            checked={mounted && theme === value}
            onChange={() => setTheme(value)}
            className="sr-only"
          />
          <Icon className="size-4" aria-hidden="true" />
          <span className="sr-only">{label}</span>
        </label>
      ))}
    </fieldset>
  );
}
