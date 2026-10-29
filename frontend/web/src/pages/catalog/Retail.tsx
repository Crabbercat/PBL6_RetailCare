export default function Retail() {
  return (
    <div className="container page">
      <h1 className="page__title">Retail locations</h1>
      <p className="page__lead">Visit a RetailCare location to inspect products and receive purchase support.</p>
      <div className="category-list" aria-label="Retail locations">
        <article className="category"><strong>HCMC Distribution Center</strong><span className="category__description">District 12, Ho Chi Minh City</span></article>
        <article className="category"><strong>Main Warehouse</strong><span className="category__description">Lot A, Industrial Zone, Nha Trang, Khanh Hoa</span></article>
      </div>
      <p className="page__lead">Public store hours and checkout are not present in the current backend contract.</p>
    </div>
  );
}
