import { brandLines } from './brandLines';
﻿import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';
import { getProducts } from '../../api/catalog';
import { groupProducts } from './options';
import './Brands.css';

type Brand = { name: string; count: number };

function BrandIcon({ name }: { name: string }) {
  const [failed, setFailed] = useState(false);
  const slug = name.toLowerCase().replace(/\s+/g, '-');
  return failed ? <span aria-hidden="true">{name[0]}</span> :
    <img alt="" width="36" height="36" onError={() => setFailed(true)}
      src={`/brands/${encodeURIComponent(slug)}.${slug === 'acnos' ? 'jpg' : 'png'}`} />;
}

export default function Brands() {
  const [brands, setBrands] = useState<Brand[]>();
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    getProducts({}, controller.signal).then(items => {
      if (controller.signal.aborted) return;
      const counts = new Map<string, Brand>();
      for (const product of groupProducts(items)) {
        const name = product.brand?.trim();
        if (!name) continue;
        const key = name.toLowerCase();
        const brand = counts.get(key) ?? { name, count: 0 };
        brand.count++;
        counts.set(key, brand);
      }
      setBrands([...counts.values()].sort((a, b) => a.name.localeCompare(b.name, 'en')));
    }).catch(() => {
      if (!controller.signal.aborted) setError('Unable to load brands. Please refresh the page.');
    });
    return () => controller.abort();
  }, []);

  const visible = brands?.filter(({ name }) => name.toLowerCase().includes(query.trim().toLowerCase()));
  return <div className="container page">
    <div className="brands-heading">
      <h1 className="page__title">Brands {brands && <small>({brands.length})</small>}</h1>
      <input type="search" placeholder="Search brands" aria-label="Search brands"
        value={query} onChange={event => setQuery(event.target.value)} />
    </div>
    {error ? <p role="alert">{error}</p> : !visible ? <p role="status">Loading brands…</p> :
      !visible.length ? <p role="status">No brands found.</p> :
      <div className="brands-grid">
        {visible.map(({ name, count }) => (
          <Link key={name} to={'/shop?brand=' + encodeURIComponent(name)}>
            <BrandIcon name={name} />
            <div><strong>{name}</strong><p>{brandLines[name.toLowerCase()]}</p><small>{count} {count === 1 ? 'product' : 'products'}</small></div>
            <ArrowUpRight size={17} aria-hidden="true" />
          </Link>
        ))}
      </div>}
  </div>;
}

