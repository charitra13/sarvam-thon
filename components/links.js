import { FilePlusIcon, LayoutDashboardIcon, PackageIcon, ReceiptTextIcon, UsersIcon } from "lucide-react";

export const pages = {
  dashboard: { href: "/", label: "Dashboard", icon: LayoutDashboardIcon },
  newBill: { href: "/invoices/new", label: "New bill", icon: FilePlusIcon },
  bills: { href: "/invoices", label: "Bills", icon: ReceiptTextIcon },
  customers: { href: "/customers", label: "Customers", icon: UsersIcon },
  items: { href: "/inventory", label: "Items", icon: PackageIcon },
};
