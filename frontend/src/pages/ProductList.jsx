import React, { useEffect, useMemo, useState } from 'react';
import { api } from '../api';
import ProductCard from '../components/ProductCard.jsx';

export default function ProductList() {
  const [data, setData] = useState(null);
  const [filter, setFilter] = useState('');
  const [error, setError] = useState(null);

  useEffect(() => {
    api.products().then(setData).catch((e) => setError(e.message));
  }, []);

  // Memoised so typing in the filter doesn't re-sort 5k products on every keystroke.
  const filtered = useMemo(() => {
    if (!data) return [];
    const needle = filter.trim().toLowerCase();
    const list = needle
      ? data.products.filter((p) => p.name.toLowerCase().includes(needle))
      : data.products;
    return [...list].sort((a, b) => Number(a.price) - Number(b.price));
  }, [data, filter]);

  if (error) return <p>Error: {error}</p>;
  if (!data) return <p>Loading…</p>;

  return (
    <>
      <h2 className="section-title">All Products ({data.count})</h2>
      <input
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
        placeholder="Filter by name…"
        style={{ padding: 8, marginBottom: 16, width: 300 }}
      />
      <div className="grid">
        {filtered.map((p) => <ProductCard key={p.id} product={p} />)}
      </div>
    </>
  );
}
