"use client";

import { ChevronLeftIcon, SearchIcon } from "lucide-react";
import Link from "next/link";
import { PaletteShortcut, useOpenPalette } from "./CommandPalette.js";
import { Button, buttonVariants } from "@/components/ui/button";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { cn } from "@/lib/utils";

// The frame every screen shares: a bar with the way back, search and the page's actions, then its heading.
export default function Page({ title, parent, description, actions, aside, table, className, children }) {
  const openPalette = useOpenPalette();
  return (
    <>
      <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center gap-2 border-b bg-background px-3 md:px-5 print:hidden">
        <SidebarTrigger />
        {parent && (
          <nav aria-label="Breadcrumb">
            <Link href={parent.href} className={buttonVariants({ variant: "ghost", className: "-ml-1 px-2 text-muted-foreground" })}><ChevronLeftIcon />{parent.label}</Link>
          </nav>
        )}
        <button
          type="button"
          onClick={openPalette}
          className="flex h-9 w-72 cursor-pointer items-center gap-2.5 rounded-md border border-input bg-card px-3 text-muted-foreground shadow-xs transition-colors duration-150 hover:bg-accent max-md:hidden"
        >
          <SearchIcon className="size-4" />
          <span className="flex-1 text-left">Search or jump to</span>
          <PaletteShortcut />
        </button>
        <div className="ml-auto flex items-center gap-2">
          <Button variant="ghost" size="icon" className="md:hidden" aria-label="Search" onClick={openPalette}><SearchIcon /></Button>
          {actions}
        </div>
      </header>
      <div className={cn(
        "@container/main mx-auto flex w-full max-w-[100rem] flex-1 flex-col gap-4 p-4 pb-10 md:p-6 md:pb-12 short:gap-3 short:pt-4 print:block print:max-w-none print:p-0",
        // Rows stay easy to follow across a wide monitor.
        table && "max-w-[85.5rem]",
        className,
      )}>
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 print:hidden">
          <div className="min-w-0">
            <h1 className="text-xl leading-tight font-semibold tracking-tight wrap-anywhere md:text-2xl">{title}</h1>
            {description && <div className="mt-1 text-muted-foreground">{description}</div>}
          </div>
          {aside}
        </div>
        {children}
      </div>
    </>
  );
}
