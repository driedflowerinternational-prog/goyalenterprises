"use client";

import { useState } from "react";
import { customerNames, productName } from "@/lib/domain";
import { useInventory } from "./inventory-provider";
import { Options } from "./ui";

/** Customer and text filter shared by the finished-goods and product-master tables. */
export function useProductFilters() {
  const { inv } = useInventory();
  const [customer, setCustomer] = useState("");
  const [query, setQuery] = useState("");

  const products = inv.products.filter(
    (p) =>
      (!customer || p.customer === customer) &&
      productName(p).toLowerCase().includes(query.trim().toLowerCase()),
  );
  const filters = (
    <div className="filters">
      <select aria-label="Customer" value={customer} onChange={(e) => setCustomer(e.target.value)}>
        <Options options={[["", "All customers"], ...Object.entries(customerNames)]} />
      </select>
      <input
        type="search"
        aria-label="Search products"
        placeholder="Search products"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
    </div>
  );
  return { products, filters };
}
