import { returnAmount } from './returns';
import { call, type CaseActivity } from '../../api/workflows';
import { StaffTable as AccountTable, StatusBadge } from '../admin/StaffTable';
import { AccountProduct, useCatalogIndex, OrderLines } from './Purchases';
import { accountTime } from './accountTime';
import CaseActivityPanel from './CaseActivityPanel';
import { getOrderItems, type OrderItem } from '../../api/sales';
import { FormEvent, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { cancelCheckout, createPaymentCase, getCheckout, getOrder, getOrderStatusHistory, listOrderPayments, listPaymentCases, type CheckoutResult, type Order, type OrderStatusHistory, type Payment, type PaymentCase } from '../../api/sales';
import { useAuth } from '../../auth/AuthContext';

const money = (value: number) => new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND', maximumFractionDigits: 0 }).format(value);

export default function OrderDetail() {
  const { orderId } = useParams();
  const catalog = useCatalogIndex();
  const [returnItem,setReturnItem]=useState('');
  const { user } = useAuth();
  const isCustomer = user?.roleId === 4;
  const [checkout, setCheckout] = useState<CheckoutResult | null>(null);
  const [cancelError, setCancelError] = useState('');
  const [order, setOrder] = useState<Order | null>(null);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [history, setHistory] = useState<OrderStatusHistory[]>([]);
  const [lines,setLines] = useState<OrderItem[]>([]);
  const selectedLine=lines.find(l=>String(l.orderItemId)===returnItem)??lines[0];
  const [cases, setCases] = useState<PaymentCase[]>([]);
  const [error, setError] = useState('');
  const [caseError, setCaseError] = useState('');
  const [caseType, setCaseType] = useState<PaymentCase['type']>('RETURN');
  const [caseAmount, setCaseAmount] = useState('');
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [quantity,setQuantity]=useState('1');
  const [used,setUsed]=useState<Record<number,number>|null>(null);
  const [paymentId,setPaymentId]=useState('');
  const payment=payments.find(p=>String(p.paymentId)===paymentId)??payments.find(p=>['SUCCESS','PAID'].includes(p.status))??payments[0];
  const paid=payment && ['SUCCESS','PAID'].includes(payment.status);
  const taken=selectedLine && used ? used[selectedLine.orderItemId]??0 : 0;
  const available=selectedLine && used ? selectedLine.quantity-taken : 0;
  const returning=caseType==='RETURN';
  const refund=caseType==='REFUND';
  const reserved=cases.filter(c=>c.paymentId===payment?.paymentId && c.type==='REFUND' && c.status!=='REJECTED')
    .reduce((sum,c)=>sum+Math.round(c.amount*100),0);
  const limit=Math.max(0,Math.round((payment?.amount??0)*100)-(refund?reserved:0))/100;
  const amount=returning ? (selectedLine && order ? returnAmount(lines,selectedLine,order.totalAmount,taken,Number(quantity)):0)
    : Number(caseAmount);
  const blocked=!payment?'No payment transaction available.':
    caseType!=='DISPUTE' && !paid?'Returns and refunds require a successful payment.':
    returning && order?.status!=='COMPLETED'?'Returns are available after delivery.':
    returning && !used?'Return quantities unavailable. Refresh to retry.':
    returning && available<=0?'No units remaining for this item.':
    refund && limit<=0?'The entire amount is already requested or refunded.':'';
  async function loadCases(id:number){
    setUsed(null);
    const next=await listPaymentCases(id);
    setCases(next);
    try {
      const activity=await Promise.all(next.filter(c=>c.type==='RETURN' && c.status!=='REJECTED')
        .map(c=>call<CaseActivity>('sales','/payment-cases/'+c.caseId+'/activity')));
      const counts:Record<number,number>={};
      for(const {lines} of activity) for(const l of lines) counts[l.order_item_id]=(counts[l.order_item_id]??0)+Number(l.quantity);
      setUsed(counts);
    } catch { setCaseError('Unable to verify previous returns. Reload before returning items.'); }
  }

  useEffect(() => {
    const id = Number(orderId);
    if (!Number.isInteger(id) || id < 1) { setError('Invalid order ID.'); return; }
    Promise.all([getOrder(id), listOrderPayments(id), getOrderStatusHistory(id), loadCases(id), getOrderItems(id).then(setLines)])
      .then(([nextOrder, nextPayments, nextHistory]) => { setOrder(nextOrder); setPayments(nextPayments); setHistory(nextHistory); setCaseAmount(''); })
      .catch((reasonValue) => setError(reasonValue instanceof Error ? reasonValue.message : 'Unable to load order'));
  }, [orderId, isCustomer]);

  useEffect(() => {
    setCheckout(null);
    if (!isCustomer || !orderId) return;
    let active = true;
    let previous='';
    const refresh = () => getCheckout(Number(orderId))
      .then(async next=>{
        if(!active) return;
        setCheckout(next);
        const key=next.orderStatus+':'+next.paymentStatus;
        if(key===previous) return;
        const [order,receipts,events]=await Promise.all([getOrder(next.orderId),listOrderPayments(next.orderId),getOrderStatusHistory(next.orderId)]);
        if(active){setOrder(order);setPayments(receipts);setHistory(events);previous=key;}
      })
      .catch(() => { /* Legacy orders do not have checkout status. */ });
    void refresh();
    const interval = setInterval(refresh, 4000);
    return () => { active = false; clearInterval(interval); };
  }, [orderId, isCustomer]);

  const cancel = async () => {
    if (!checkout || submitting) return;
    setSubmitting(true);
    setCancelError('');
    try { setCheckout(await cancelCheckout(checkout.orderId)); }
    catch (reasonValue) { setCancelError(reasonValue instanceof Error ? reasonValue.message : 'Unable to cancel order'); }
    finally { setSubmitting(false); }
  };

  const submitCase = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const id = Number(orderId);
    if(blocked || !payment || submitting) return;
    if(returning && (!Number.isInteger(Number(quantity)) || Number(quantity)<1 || Number(quantity)>available)){
      setCaseError('Choose a valid return quantity.'); return;
    }
    if(!Number.isFinite(amount) || amount<=0 || amount>limit || !reason.trim()){
      setCaseError('Check the amount and enter a reason.'); return;
    }
    setSubmitting(true); setCaseError('');
    try {
      await createPaymentCase(payment.paymentId,caseType,amount,reason.trim(),returning?selectedLine.orderItemId:undefined,returning?Number(quantity):undefined);
      setReason('');setQuantity('1');setCaseAmount('');setUsed(null);
      try { await loadCases(id); } catch { setCaseError('Request saved. Reload to view the latest requests.'); }
    }
    catch (reasonValue) { setCaseError(reasonValue instanceof Error ? reasonValue.message : 'Unable to submit request'); }
    finally { setSubmitting(false); }
  };

  if (error) return <div className="container page"><p className="form-error" role="alert">{error}</p><Link to="/profile?tab=orders" className="btn btn--ghost">Back to orders</Link></div>;
  if (!order) return <div className="container page"><p role="status">Loading order...</p></div>;
  return <div className="container page">
    <Link to="/profile?tab=orders" className="text-link">← Back to orders</Link><h1 className="page__title">Order #{order.orderId}</h1>
    <section className="account-section"><h2>Order items</h2><OrderLines order={order} lines={lines} catalog={catalog} /></section>
    <div className="account-panels">
      <section className="account-panel"><h2>Order information</h2><p>Created: {accountTime(order.createdAt)}</p><p>Status: <StatusBadge value={order.status}/></p><p className="order-total">Total: <strong>{money(Number(order.totalAmount))}</strong></p></section>
      <section className="account-panel"><h2>Payment</h2>{payments.length ? <AccountTable columns={['Method','Amount','Paid at','Status']}>
        {payments.map(p=><tr key={p.paymentId}><td>{p.method}</td><td>{money(Number(p.amount))}</td><td>{p.paidAt?accountTime(p.paidAt):'Not completed'}</td><td><StatusBadge value={p.status}/></td></tr>)}
      </AccountTable> : <p>No payment transactions yet.</p>}</section>
      <section className="account-panel"><h2>Status history</h2>{history.length ? <ol className="timeline">{history.map((item) => <li key={item.historyId}><strong>{item.toStatus}</strong><span>{accountTime(item.createdAt)}{item.reason ? ` · ${item.reason}` : ''}</span></li>)}</ol> : <p>No status history yet.</p>}</section>
    </div>
    {checkout && <section className="account-section">
      <p role="status">Checkout: {checkout.checkoutStatus} · Payment: {checkout.paymentStatus ?? 'Not initialized'}</p>
      {['PENDING', 'CONFIRMED'].includes(checkout.orderStatus) &&
        (!checkout.paymentStatus || ['PENDING', 'FAILED', 'CANCELLED'].includes(checkout.paymentStatus)) &&
        <button className="btn btn--ghost" disabled={submitting} onClick={() => void cancel()}>Cancel order</button>}
      {cancelError && <p className="form-error" role="alert">{cancelError}</p>}
    </section>}
    {<section className="account-section"><h2>Returns, refunds &amp; disputes</h2><p>Requests are recorded for review. Approval, policy eligibility and any refund remain controlled by the backend.</p>
      {caseError && <p className="form-error" role="alert">{caseError}</p>}
      {cases.length ? <AccountTable columns={['Request','Amount','Activity','Status']}>
        {cases.map(item=><tr key={item.caseId}><td>{item.type}<small>{accountTime(item.createdAt)}</small></td><td>{money(Number(item.amount))}</td>
          <td>{item.reason}{item.decisionReason && <small>Decision: {item.decisionReason}</small>}<CaseActivityPanel id={item.caseId} open={item.status==="REQUESTED"} staff={!isCustomer}/></td>
          <td><StatusBadge value={item.status}/></td></tr>)}
      </AccountTable> : <p>No requests yet.</p>}
      <form className="profile-form" onSubmit={submitCase}>
        <label>Request type<select value={caseType} onChange={e=>{setCaseType(e.target.value as PaymentCase['type']);setCaseAmount('');setCaseError('')}}>
          <option value="RETURN">Return</option><option value="REFUND">Refund</option><option value="DISPUTE">Dispute</option>
        </select></label>
        <label>Payment<select value={payment?.paymentId??''} onChange={e=>{setPaymentId(e.target.value);setCaseAmount('')}}>
          {payments.map(p=><option key={p.paymentId} value={p.paymentId}>#{p.paymentId} · {p.method} · {p.status} · {money(p.amount)}</option>)}
        </select></label>
        {returning && <>
          <label>Order item<select required name="item" value={selectedLine?.orderItemId??''} onChange={e=>{setReturnItem(e.target.value);setQuantity('1');setCaseError('')}}>
            {lines.map(l=><option key={l.orderItemId} value={l.orderItemId}>{catalog.get(l.variantId)?.variant_name || 'Item #'+l.variantId} × {l.quantity}</option>)}
          </select></label>
          {selectedLine && <AccountProduct product={catalog.get(selectedLine.variantId)} fallback={'Item #'+selectedLine.variantId}/>}
          <label>Quantity<input type="number" required name="quantity" min="1" max={available} disabled={available<1} value={quantity} onChange={e=>setQuantity(e.target.value)}/>
            {used && <small>Already requested: {taken} · Available: {available}</small>}
          </label>
        </>}
        <label>{returning?'Return value after discounts':refund?'Refund amount':'Disputed amount'}
          <input type="number" min="0.01" max={limit} step="0.01" readOnly={returning} value={returning?amount.toFixed(2):caseAmount} onChange={e=>setCaseAmount(e.target.value)} required/>
          {!returning && <small>Maximum: {limit.toFixed(2)} ₫</small>}
        </label>
        <label>Reason<textarea value={reason} maxLength={500} onChange={e=>setReason(e.target.value)} required rows={3}/></label>
        {blocked && <p role="status">{blocked}</p>}
        <button className="btn btn--primary" disabled={submitting || !!blocked || amount<=0 || amount>limit}>{submitting?'Submitting...':'Submit request'}</button>
      </form>
    </section>}
  </div>;
}
