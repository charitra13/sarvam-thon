"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { addCustomerAction } from "../app/actions.js";
import Page from "./Page.js";
import SearchInput from "./SearchInput.js";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

function normalizePhone(value) {
  return String(value ?? "").replace(/[\s\-()]/g, "").toLowerCase();
}

function sortCustomers(list) {
  return [...list].sort(
    (a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()) || a.name.localeCompare(b.name) || a.id - b.id,
  );
}

export default function CustomersPanel({ initialCustomers }) {
  const [customers, setCustomers] = useState(initialCustomers);
  const [search, setSearch] = useState("");
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [added, setAdded] = useState(null);
  const inFlight = useRef(false);

  useEffect(() => {
    setCustomers(initialCustomers);
  }, [initialCustomers]);

  const indexed = useMemo(
    () =>
      customers.map((customer) => ({
        customer,
        nameKey: customer.name.toLocaleLowerCase("en-IN"),
        phoneKey: normalizePhone(customer.phone),
      })),
    [customers],
  );

  const query = search.trim().toLocaleLowerCase("en-IN");
  const phoneQuery = normalizePhone(search);
  const visible = useMemo(() => {
    if (!query) return customers;
    return indexed
      .filter(({ nameKey, phoneKey }) => nameKey.includes(query) || (phoneQuery && phoneKey.includes(phoneQuery)))
      .map(({ customer }) => customer);
  }, [customers, indexed, query, phoneQuery]);

  async function handleAdd(event) {
    event.preventDefault();
    if (inFlight.current || pending) return;
    inFlight.current = true;
    setPending(true);
    setError("");
    setAdded(null);
    try {
      const result = await addCustomerAction({ name, phone, address });
      if (result?.error) {
        setError(result.error);
      } else if (result?.customer) {
        const created = result.customer;
        setCustomers((prev) =>
          prev.some((c) => c.id === created.id) ? prev : sortCustomers([...prev, created]),
        );
        setAdded(created);
        setName("");
        setPhone("");
        setAddress("");
        setSearch("");
      } else {
        setError("Could not add the customer.");
      }
    } catch {
      setError("Could not add the customer. Check your connection, or sign in again in another tab, then retry.");
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  const field = (key, label, input, className) => (
    <Field className={className}>
      <FieldLabel htmlFor={`customer-${key}`}>{label}</FieldLabel>
      <Input id={`customer-${key}`} name={key} disabled={pending} {...input} />
    </Field>
  );

  return (
    <Page
      title="Customers"
      table
      description={`${customers.length.toLocaleString("en-IN")} ${customers.length === 1 ? "customer" : "customers"}`}
      actions={<Button aria-expanded={adding} onClick={() => setAdding((open) => !open)}>{adding ? "Close" : "Add customer"}</Button>}
    >
      {adding && (
        <Card className="py-0">
          <form onSubmit={handleAdd} aria-label="Add a customer" className="grid gap-4 p-5 @2xl/main:grid-cols-3">
            {field("name", "Name", {
              value: name,
              onChange: (event) => setName(event.target.value),
              required: true,
              autoFocus: true,
              maxLength: 200,
              placeholder: "e.g. Gupta Public School",
            })}
            {field("phone", "Phone", {
              type: "tel",
              value: phone,
              onChange: (event) => setPhone(event.target.value),
              maxLength: 40,
              placeholder: "Optional",
            })}
            {field("address", "Address", {
              value: address,
              onChange: (event) => setAddress(event.target.value),
              maxLength: 500,
              placeholder: "Optional",
            })}
            <div className="flex flex-wrap items-center gap-3 @2xl/main:col-span-3">
              <Button type="submit" disabled={pending}>{pending ? "Adding…" : "Add customer"}</Button>
              <div aria-live="polite" aria-atomic="true">
                {error && <span className="text-destructive" role="alert">{error}</span>}
                {added && (
                  <span role="status">
                    Added <Link className="font-medium underline underline-offset-4" href={`/customers/${added.id}`}>{added.name}</Link>.
                  </span>
                )}
              </div>
            </div>
          </form>
        </Card>
      )}

      <section aria-label="Customers">
        <Card className="gap-0 py-0">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b px-5 py-4">
            <SearchInput
              label="Search customers"
              placeholder="Name or phone number"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              className="w-full sm:max-w-80"
            />
            <p className="text-muted-foreground max-sm:empty:absolute" role="status">
              {query && `Showing ${visible.length.toLocaleString("en-IN")} of ${customers.length.toLocaleString("en-IN")}`}
            </p>
          </div>
          {visible.length ? (
            <Table label="Customer list">
              <TableHeader>
                <TableRow>
                  <TableHead scope="col" className="pl-5">Customer</TableHead>
                  <TableHead scope="col" className="max-md:pr-5">Phone</TableHead>
                  <TableHead scope="col" className="max-md:hidden">Address</TableHead>
                  <TableHead scope="col" className="w-32 pr-5 text-right max-md:hidden">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {visible.map((customer) => (
                  <TableRow key={customer.id}>
                    <TableCell className="pl-5">
                      <Link className="font-medium wrap-anywhere underline-offset-4 hover:underline max-md:-my-2.5 max-md:inline-block max-md:py-2.5" href={`/customers/${customer.id}`} prefetch={false}>{customer.name}</Link>
                      {customer.address && <div className="text-muted-foreground md:hidden">{customer.address}</div>}
                    </TableCell>
                    <TableCell className="whitespace-nowrap tabular-nums max-md:pr-5">{customer.phone || <span className="text-muted-foreground">—</span>}</TableCell>
                    <TableCell className="text-muted-foreground max-md:hidden">{customer.address || "—"}</TableCell>
                    <TableCell className="py-0 pr-5 text-right align-middle max-md:hidden">
                      <Link href={`/invoices/new?customer=${customer.id}`} prefetch={false} aria-label={`New bill for ${customer.name}`} className={buttonVariants({ variant: "outline", size: "sm" })}>New bill</Link>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <Empty className="py-16">
              <EmptyHeader>
                <EmptyTitle>{customers.length ? "Nothing matches this search" : "No customers yet"}</EmptyTitle>
                <EmptyDescription>{customers.length ? "Try a different name or phone number." : "Add the first customer, then make a bill for them."}</EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                {customers.length
                  ? <Button variant="outline" onClick={() => setSearch("")}>Clear search</Button>
                  : !adding && <Button onClick={() => setAdding(true)}>Add customer</Button>}
              </EmptyContent>
            </Empty>
          )}
        </Card>
      </section>
    </Page>
  );
}
