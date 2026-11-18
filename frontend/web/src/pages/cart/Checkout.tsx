import { FormEvent, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { createOrder, createPayment, listCustomers, updateOrderStatus, updatePaymentStatus, type Customer, type Order, type Payment } from '../../api/sales';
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
    let order: Order | null = null;
    let payment: Payment | null = null;
    const checkoutKey = `web-${simpleHash(JSON.stringify({ customerId: customer.customerId, items: items.map(({ product, quantity }) => [product.variant_id, quantity]) }))}`;
    try {
      const orderItems = items.map(({ product, quantity }) => ({ variantId: product.variant_id!, quantity, unitPrice: product.price! }));
      order = await createOrder(customer.customerId, orderItems, checkoutKey);
      if (order.status === 'PENDING') await updateOrderStatus(order.orderId, 'CONFIRMED');
      payment = await createPayment(order.orderId, Number(order.totalAmount), method, `${checkoutKey}-payment`);
      if (payment.status === 'SUCCESS') clear();
      navigate(`/orders/${order.orderId}`);
    } catch (e) {
      if (payment && payment.status === 'PENDING') {
        try { await updatePaymentStatus(payment.paymentId, 'FAILED'); } catch { /* preserve original checkout error */ }
      }
      if (order && order.status !== 'CANCELLED') {
        try { await updateOrderStatus(order.orderId, 'CANCELLED'); } catch { /* backend reconciliation can retry release */ }
      }
      setError(e instanceof Error ? e.message : 'Unable to complete checkout');
    } finally {
      setSaving(false);
    }
  };

  if (!user) return <div className="container page"><p>Please sign in before checkout.</p><Link to="/login" className="btn btn--primary">Sign in</Link></div>;
  return <div className="container page"><h1 className="page__title">Checkout</h1>{error && <p className="form-error" role="alert">{error}</p>}{!items.length ? <p>Your cart is empty. <Link to="/shop">Continue shopping</Link></p> : <form className="checkout-form" onSubmit={submit}><h2>Shipping information</h2>{customer ? <><p><strong>{customer.fullname}</strong></p><p>{customer.phone}</p><p>{customer.address || 'No shipping address saved'}</p><p>{customer.email}</p></> : <p>No customer profile found. Please complete your profile first.</p>}<label>Payment method<select value={method} onChange={(event) => setMethod(event.target.value)}><option value="COD">Cash on delivery (mock)</option><option value="BANK_TRANSFER">Bank transfer (mock)</option></select></label><p className="checkout-note">Payment is created as pending. Confirmation requires a configured payment provider or explicitly enabled development mock webhook.</p><div className="checkout-total"><span>Total</span><strong>{money(total)}</strong></div><button className="btn btn--primary" disabled={!customer || saving}>{saving ? 'Processing...' : 'Place order'}</button></form>}</div>;
}

function simpleHash(value: string) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) hash = Math.imul(hash ^ value.charCodeAt(index), 16777619);
  return (hash >>> 0).toString(36);
}
