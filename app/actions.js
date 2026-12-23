"use server";

import { revalidatePath } from "next/cache";
import * as data from "../lib/data.js";

// Logs the real error server-side and hands the UI a friendly message.
async function attempt(message, fn) {
  try {
    return await fn();
  } catch (error) {
    console.error(message, error);
    return { error: message };
  }
}

const toInt = (v) => Number.parseInt(v, 10);
const toMoney = (v) => Math.round(Number(v) * 100) / 100;

export async function updateItemAction(_prev, formData) {
  const id = toInt(formData.get("id"));
  const sell_price = toMoney(formData.get("sell_price"));
  if (!id || !(sell_price >= 0)) return { error: "Enter a valid rate." };
  return attempt("Could not update the item.", async () => {
    await data.updateItem({ id, sell_price });
    revalidatePath("/", "layout");
    return { ok: true };
  });
}

export async function addItemAction(_prev, formData) {
  const name = String(formData.get("name") ?? "").trim().toUpperCase();
  const item = {
    name,
    category: String(formData.get("category") ?? "").trim() || "Uncategorized",
    unit: String(formData.get("unit") ?? "").trim() || "pc",
    sell_price: toMoney(formData.get("sell_price")) || 0,
  };
  if (!name) return { error: "Add the item name." };
  return attempt("Could not add the item.", async () => {
    await data.addItem(item);
    revalidatePath("/", "layout");
    return { ok: true };
  });
}
