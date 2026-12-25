"use server";

import { revalidatePath } from "next/cache";
import { signedIn } from "../lib/auth.js";
import { validateBill } from "../lib/bill.js";
import * as data from "../lib/data.js";

// Checks the login (an action can be called from any page, even the public one), logs the real
// error server-side and hands the UI a friendly message.
async function attempt(message, fn) {
  try {
    if (!(await signedIn())) return { error: "You are signed out. Sign in again in another tab, then retry." };
    return await fn();
  } catch (error) {
    console.error(message, error);
    return { error: message };
  }
}

export async function saveBillAction(payload) {
  return attempt("Could not save the bill.", async () => {
    const { bill, error } = validateBill(payload);
    if (error) return { error };
    // No revalidatePath: it would send the whole New bill page, catalog included, to a form that is about to leave it.
    return data.createBill(bill);
  });
}

export async function cancelBillAction(id) {
  return attempt("Could not cancel the bill.", async () => {
    const cancelled = await data.cancelBill(id);
    if (!cancelled) return { error: "Bill not found or already cancelled." };
    revalidatePath("/", "layout");
    return { ok: true };
  });
}

export async function addCustomerAction(input) {
  return attempt("Could not add the customer.", async () => {
    if (!input || typeof input !== "object" || Array.isArray(input)) {
      return { error: "Enter the customer name." };
    }
    const name = typeof input.name === "string" ? input.name.trim() : "";
    if (!name || name.length > 200) return { error: "Enter a valid customer name." };
    if (input.phone !== null && input.phone !== undefined && (typeof input.phone !== "string" || input.phone.trim().length > 40)) {
      return { error: "Phone number must be 40 characters or fewer." };
    }
    if (input.address !== null && input.address !== undefined && (typeof input.address !== "string" || input.address.trim().length > 500)) {
      return { error: "Address must be 500 characters or fewer." };
    }
    const result = await data.addCustomer(input);
    if (result.error) return result;
    revalidatePath("/", "layout");
    return result;
  });
}

export async function updateItemAction(_prev, formData) {
  return attempt("Could not update the item.", async () => {
    if (!(formData instanceof FormData)) return { error: "Could not update the item." };
    const id = formData.get("id");
    const name = formData.has("name") ? String(formData.get("name") ?? "").trim() : undefined;
    const unit = formData.has("unit") ? String(formData.get("unit") ?? "").trim() : undefined;
    const sell_price = formData.get("sell_price");
    const result = await data.updateItem({ id, name, unit, sell_price });
    if (result.error) return result;
    revalidatePath("/", "layout");
    return { ok: true };
  });
}

export async function addItemAction(_prev, formData) {
  return attempt("Could not add the item.", async () => {
    if (!(formData instanceof FormData)) return { error: "Could not add the item." };
    const item = {
      name: String(formData.get("name") ?? "").trim(),
      category: String(formData.get("category") ?? "").trim() || "Uncategorized",
      unit: String(formData.get("unit") ?? "").trim() || "pc",
      sell_price: formData.get("sell_price"),
    };
    if (!item.name) return { error: "Add the item name." };
    const result = await data.addItem(item);
    if (result.error) return result;
    revalidatePath("/", "layout");
    return { ok: true, item: result.item };
  });
}
