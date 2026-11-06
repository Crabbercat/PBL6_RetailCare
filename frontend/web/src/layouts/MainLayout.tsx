import { Suspense } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import Footer from '../components/Footer';
import Header from '../components/Header';

function PageLoader() {
  return (
    <div className="page-loader" role="status" aria-live="polite">
      <span className="page-loader__spinner" aria-hidden="true" />
      <span>Loading…</span>
    </div>
  );
}

export default function MainLayout() {
	const location = useLocation();
	const pageKey = `${location.pathname}${location.search}`;

  return (
    <div className="layout">
      <Header />
      <main className="layout__main">
        <div className="page-transition" key={pageKey}>
          <Suspense fallback={<PageLoader />}>
            <Outlet />
          </Suspense>
        </div>
      </main>
      <Footer />
    </div>
  );
}
