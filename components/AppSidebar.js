"use client";

import { LogOutIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { logoutAction } from "../app/login/actions.js";
import { Mark, Wordmark } from "./Brand.js";
import ThemeSwitch from "./ThemeSwitch.js";
import { pages } from "./links.js";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";

export default function AppSidebar({ counts }) {
  const path = usePathname();
  const { setOpenMobile } = useSidebar();
  const groups = [
    { label: "Billing", links: [pages.dashboard, pages.newBill, pages.bills] },
    { label: "Records", links: [{ ...pages.customers, count: counts.customers }, { ...pages.items, count: counts.items }] },
  ];
  const isActive = (href) => {
    if (href === "/") return path === "/";
    if (href === "/invoices" && path === "/invoices/new") return false;
    return path === href || path.startsWith(`${href}/`);
  };

  return (
    <Sidebar className="print:hidden">
      <nav aria-label="Main" className="flex min-h-0 flex-1 flex-col">
        <SidebarHeader className="h-14 flex-row items-center gap-3 border-b px-3.5">
          <Mark />
          <Wordmark className="group-data-[state=collapsed]/sidebar:invisible" />
        </SidebarHeader>
        <SidebarContent className="py-2.5">
          {groups.map(({ label, links }) => (
            <SidebarGroup key={label} className="px-2.5">
              <p className="px-2.5 pb-1.5 text-xs font-medium whitespace-nowrap text-muted-foreground group-data-[state=collapsed]/sidebar:invisible">{label}</p>
              <SidebarMenu className="gap-0.5">
                {links.map(({ href, label: text, icon: Icon, count }) => (
                  <SidebarMenuItem key={href}>
                    <SidebarMenuButton
                      tooltip={text}
                      isActive={isActive(href)}
                      render={<Link href={href} aria-current={isActive(href) ? "page" : undefined} onClick={() => setOpenMobile(false)} />}
                    >
                      <Icon />
                      <span className="flex-1">{text}</span>
                      {count !== undefined && <span className="text-xs font-normal text-muted-foreground tabular-nums">{count.toLocaleString("en-IN")}</span>}
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroup>
          ))}
        </SidebarContent>
      </nav>
      <SidebarFooter role="region" aria-label="Settings" className="border-t p-2.5">
        <ThemeSwitch className="group-data-[state=collapsed]/sidebar:flex-col" />
        <form action={logoutAction}>
          <SidebarMenuButton type="submit" tooltip="Sign out">
            <LogOutIcon />
            <span>Sign out</span>
          </SidebarMenuButton>
        </form>
      </SidebarFooter>
    </Sidebar>
  );
}
