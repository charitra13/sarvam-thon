-- Shop-confirmed slip spellings for inventory items (e.g. "pen doms inakstra" -> one SKU).
-- No need to run this by hand since 2.1.0: init() in lib/data.js creates the same table.
-- Rows are added when a bill is saved with an item a person picked for a line.

create table if not exists item_aliases (
  id serial primary key,
  alias text not null check (length(alias) between 3 and 200),
  item_id int not null references items(id) on delete cascade,
  invoice_id int references invoices(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (alias, item_id)
);
