import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../api';
import ProductCard from '../components/ProductCard.jsx';

// Tiny debounce so we don't hammer the API on every keystroke when this page
// is reached from rapid typing.
function useDebouncedValue(value, ms) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return debounced;
}

export default function Search() {
  const [params] = useSearchParams();
  const q = params.get('q') || '';
  const debouncedQ = useDebouncedValue(q, 200);
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!debouncedQ) return;
    setData(null);
    api.search(debouncedQ).then(setData).catch((e) => setError(e.message));
  }, [debouncedQ]);

  if (!q) return <p>Type something in the search box.</p>;
  if (error) return <p>Error: {error}</p>;
  if (!data) return <p>Searching…</p>;

  return (
    <>
      <h2 className="section-title">Results for "{q}" ({data.count})</h2>
      <div className="grid">
        {data.results.map((p) => <ProductCard key={p.id} product={p} />)}
      </div>
    </>
  );
}
