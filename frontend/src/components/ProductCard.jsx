import React, { memo } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { fromNow, truncate } from '../utils/time.js';

function ProductCard({ product }) {
  const name = truncate(product.name, 36);
  const when = fromNow(product.created_at);
  return (
    <Link to={`/products/${product.id}`} className="card">
      <img
        src={api.thumbnailUrl(product.id)}
        alt={product.name}
        loading="lazy"
        decoding="async"
        width="200"
        height="200"
      />
      <h3>{name}</h3>
      {product.category && <span className="pill">{product.category.name}</span>}
      <div className="price">LKR {Number(product.price).toLocaleString()}</div>
      {when && <div style={{ fontSize: 12, color: '#888' }}>{when}</div>}
    </Link>
  );
}

export default memo(ProductCard);
