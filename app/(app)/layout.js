import { cookies } from "next/headers";
import { countCustomersAndItems } from "../../lib/data.js";
import AppSidebar from "../../components/AppSidebar.js";
import CommandPalette from "../../components/CommandPalette.js";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";

export default async function AppLayout({ children }) {
  const [store, counts] = await Promise.all([cookies(), countCustomersAndItems()]);
  return (
    <TooltipProvider delay={150}>
      <SidebarProvider defaultOpen={store.get("sidebar_state")?.value !== "false"} className="print:block">
        <CommandPalette>
          <AppSidebar counts={counts} />
          <SidebarInset>{children}</SidebarInset>
        </CommandPalette>
      </SidebarProvider>
    </TooltipProvider>
  );
}
