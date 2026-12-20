import { FormEvent, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { getCheckout, listCustomers, startCheckout, type Customer } from '../../api/sales';
import { useAuth } from '../../auth/AuthContext';
import { useCart } from '../../cart/CartContext';

const money = (value: number) => new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND', maximumFractionDigits: 0 }).format(value);

export default function Checkout() {
  const { user } = useAuth();
  const { items, total, clear } = useCart();
  const navigate = useNavigate();
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [method, setMethod] = useState('COD');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const attempt = useRef<{ fingerprint: string; key: string } | null>(null);

  useEffect(() => {
    if (!user) return;
    listCustomers().then((all) => setCustomer(all.find((item) => item.userId === user.userId) ?? null))
      .catch((e) => setError(e instanceof Error ? e.message : 'Unable to load customer profile'));
  }, [user]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!customer || !items.length || items.some(({ product, quantity }) => !product.variant_id || product.price === null || quantity < 1 || quantity > product.quantity)) return;
    setSaving(true);
    setError(null);
    try {
      const orderItems = items.map(({ product, quantity }) => ({ variantId: product.variant_id!, quantity }));
      const fingerprint = JSON.stringify({ customerId: customer.customerId, orderItems, method });
      if (attempt.current?.fingerprint !== fingerprint) {
        attempt.current = { fingerprint, key: crypto.randomUUID() };
      }
      let checkout = await startCheckout(orderItems, method, attempt.current.key);
      for (let check = 0; checkout.checkoutStatus === 'RESERVING' && check < 8; check += 1) {
        await new Promise((resolve) => setTimeout(resolve, 1000));
        checkout = await getCheckout(checkout.orderId);
      }
      if (checkout.checkoutStatus === 'INVENTORY_FAILED') {
        attempt.current = null;
        setError('Could not allocate stock. Check availability before trying again.');
        return;
      }
      if (!checkout.paymentId) {
        setError('Stock allocation is still pending. Submit again to check the same order.');
        return;
      }
      attempt.current = null;
      clear();
      navigate(`/orders/${checkout.orderId}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to complete checkout');
    } finally {
      setSaving(false);
    }
  };

  if (!user) return <div className="container page"><p>Please sign in before checkout.</p><Link to="/login" className="btn btn--primary">Sign in</Link></div>;
  return <div className="container page"><h1 className="page__title">Checkout</h1>{error && <p className="form-error" role="alert">{error}</p>}{!items.length ? <p>Your cart is empty. <Link to="/shop">Continue shopping</Link></p> : <form className="checkout-form" onSubmit={submit}><h2>Shipping information</h2>{customer ? <><p><strong>{customer.fullname}</strong></p><p>{customer.phone}</p><p>{customer.address || 'No shipping address saved'}</p><p>{customer.email}</p></> : <p>No customer profile found. Please complete your profile first.</p>}<label>Payment method<select value={method} onChange={(event) => setMethod(event.target.value)}><option value="COD">Cash on delivery (mock)</option><option value="BANK_TRANSFER">Bank transfer (mock)</option></select></label><p className="checkout-note">Payment is created as pending. Confirmation requires a configured payment provider or explicitly enabled development mock webhook.</p><div className="checkout-total"><span>Total</span><strong>{money(total)}</strong></div><button className="btn btn--primary" disabled={!customer || saving}>{saving ? 'Processing...' : 'Place order'}</button></form>}</div>;
}
