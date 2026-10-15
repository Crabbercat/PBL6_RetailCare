const PRODUCTS = Array.from({ length: 8 }, (_, i) => ({
  id: i + 1,
  name: `Product ${i + 1}`,
  price: (19 + i * 6).toFixed(2),
}));

export default function Shop() {
  return (
    <div className="container page">
      <h1 className="page__title">Shop</h1>
      <div className="product-grid">
        {PRODUCTS.map((p) => (
          <article key={p.id} className="product">
            <div className="product__image" aria-hidden="true" />
            <h2 className="product__name">{p.name}</h2>
            <p className="product__price">${p.price}</p>
          </article>
        ))}
      </div>
    </div>
  );
}
