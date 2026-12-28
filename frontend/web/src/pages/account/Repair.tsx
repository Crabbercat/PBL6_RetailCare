import { StaffTable as AccountTable, StatusBadge } from '../admin/StaffTable';
import { AccountProduct, useCatalogIndex } from './Purchases';
import { accountTime } from './accountTime';
import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { listCustomers, listProductUnits, type ProductUnit } from '../../api/sales';
import { createServiceRequest, getRepairHistory, getRepairRecord, listRepairPayments, listServiceRequests, payRepair, submitCustomerDecision, updateRepairStatus, type RepairHistory, type RepairPayment, type RepairRecord, type ServiceRequest } from '../../api/repair';
import { useAuth } from '../../auth/AuthContext';
import { RepairAssistantSplit } from '../../modules/assistant/RepairAssistantSplit';

const money = (value: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'VND', maximumFractionDigits: 0 }).format(value);

export default function Repair() {
  const catalog = useCatalogIndex();
  const { user } = useAuth();
  const isCustomer = user?.roleId === 4;
  const [customerId, setCustomerId] = useState<number | null>(null);
  const [units, setUnits] = useState<ProductUnit[]>([]);
  const [items, setItems] = useState<ServiceRequest[]>([]);
  const [selectedRepairId, setSelectedRepairId] = useState<number | null>(null);
  const [record, setRecord] = useState<RepairRecord | null>(null);
  const [history, setHistory] = useState<RepairHistory[]>([]);
  const [payments, setPayments] = useState<RepairPayment[]>([]);
  const [variantId, setVariantId] = useState(() => new URLSearchParams(location.search).get('unit') ?? '');
  const [condition, setCondition] = useState('Device is not working properly');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [detailError, setDetailError] = useState('');
  const [message, setMessage] = useState('');
  const pendingRequest = useRef<{ payload: string; key: string } | null>(null);

  const loadRequests = useCallback((id?: number) => listServiceRequests(id).then((next) => {
    setItems(next);
    setSelectedRepairId((current) => current ?? next[0]?.items[0]?.repairId ?? null);
  }), []);

  useEffect(() => {
    if (!user) return;
    setError('');
    if (!isCustomer) {
      setCustomerId(null);
      setUnits([]);
      loadRequests().catch((reason) => setError(reason instanceof Error ? reason.message : 'Unable to load repair data'));
      return;
    }
    listCustomers().then((customers) => {
      const customer = customers.find((item) => item.userId === user.userId);
      if (!customer) throw new Error('No customer profile is linked to this account.');
      setCustomerId(customer.customerId);
      return Promise.all([listProductUnits(customer.customerId), loadRequests(customer.customerId)] as const);
    }).then(([nextUnits]) => { setUnits(nextUnits); }).catch((reason) => setError(reason instanceof Error ? reason.message : 'Unable to load repair data'));
  }, [user, isCustomer, loadRequests]);

  const refreshDetail = useCallback(async () => {
    if (!selectedRepairId) return;
    if (isCustomer && !customerId) return;
    const scope = isCustomer ? (customerId ?? undefined) : undefined;
    const [nextRecord, nextHistory, nextPayments] = await Promise.all([
      getRepairRecord(selectedRepairId, scope),
      getRepairHistory(selectedRepairId),
      listRepairPayments(selectedRepairId, scope),
    ]);
    setRecord(nextRecord); setHistory(nextHistory); setPayments(nextPayments);
  }, [selectedRepairId, isCustomer, customerId]);

  useEffect(() => {
    if (!selectedRepairId) return;
    if (isCustomer && !customerId) return;
    setDetailError('');
    refreshDetail().catch((reason) => setDetailError(reason instanceof Error ? reason.message : 'Unable to load repair details'));
  }, [selectedRepairId, isCustomer, customerId, refreshDetail]);

  const refreshAll = useCallback(() => {
    const scope = isCustomer ? (customerId ?? undefined) : undefined;
    if (isCustomer && !scope) return;
    void loadRequests(scope).catch(() => {});
    void refreshDetail().catch(() => {});
  }, [isCustomer, customerId, loadRequests, refreshDetail]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const selectedUnit = units.find((unit) => String(unit.unitId) === variantId);
    if (!user || !customerId || !selectedUnit?.variantId || !description.trim()) { setError('Select one of your registered devices and describe the issue.'); return; }
    setSaving(true); setError(''); setMessage('');
    const command = {
      createdBy: user.userId,
      customerId,
      description: description.trim(),
      items: [{ unitId: selectedUnit.unitId, variantId: selectedUnit.variantId, condition: condition.trim() }],
    };
    const payload = JSON.stringify(command);
    try {
      if (pendingRequest.current?.payload !== payload) {
        pendingRequest.current = { payload, key: crypto.randomUUID() };
      }
      await createServiceRequest(command, pendingRequest.current.key);
      pendingRequest.current = null;
      setVariantId('');
      setDescription('');
      setMessage('Repair request submitted.');
      await loadRequests(customerId);
    }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to submit repair request'); }
    finally { setSaving(false); }
  };

  const decide = async (decision: 'APPROVE' | 'REJECT') => {
    if (!record || !customerId) return;
    setSaving(true); setDetailError('');
    try { await submitCustomerDecision(record.repairId, customerId, decision); await refreshDetail(); await loadRequests(customerId); }
    catch (reason) { setDetailError(reason instanceof Error ? reason.message : 'Unable to update repair decision'); }
    finally { setSaving(false); }
  };

  const pay = async () => {
    if (!record || !customerId || record.cost === null) return;
    const paid = payments.filter((item) => item.status === 'SUCCESS').reduce((sum, item) => sum + Number(item.amount), 0);
    const remaining = Number(record.cost) - paid;
    if (remaining <= 0) return;
    setSaving(true); setDetailError('');
    try { await payRepair(record.repairId, customerId, remaining); await refreshDetail(); }
    catch (reason) { setDetailError(reason instanceof Error ? reason.message : 'Unable to create repair payment'); }
    finally { setSaving(false); }
  };

  const confirmReturned = async () => {
    if (!record || !user) return;
    setSaving(true); setDetailError(''); setMessage('');
    try {
      await updateRepairStatus(record.repairId, user.userId, 'RETURNED');
      setMessage(isCustomer
        ? `Device receipt confirmed for repair #${record.repairId}.`
        : `Device handover confirmed for repair #${record.repairId}. Waiting for the customer to confirm receipt. Receipt will be confirmed automatically after 24 hours.`);
      await refreshDetail();
      await loadRequests(isCustomer ? (customerId ?? undefined) : undefined);
    }
    catch (reason) { setDetailError(reason instanceof Error ? reason.message : 'Unable to update return confirmation'); }
    finally { setSaving(false); }
  };

  if (!user) return <div className="container page"><p>Please sign in to create a repair request.</p><Link to="/auth/login" className="btn btn--primary">Sign in</Link></div>;
  const paid = payments.filter((item) => item.status === 'SUCCESS').reduce((sum, item) => sum + Number(item.amount), 0);
  const remaining = record?.cost === null || record?.cost === undefined ? 0 : Number(record.cost) - paid;
  const returnableStatuses = new Set(['COMPLETED', 'CANCELLED', 'UNREPAIRABLE']);
  const pendingReturnRepairIds = isCustomer
    ? items.flatMap((req) => req.items.filter((i) => returnableStatuses.has(i.status) && Boolean(i.handedOverAt)).map((i) => i.repairId))
    : [];
  const isReturnableRecord = record !== null && returnableStatuses.has(record.status);
  const canTechnicianHandover = !isCustomer && isReturnableRecord && !record.handedOverAt
    && (record.status !== 'COMPLETED' || remaining <= 0);
  const canCustomerConfirmReturn = isCustomer && isReturnableRecord && Boolean(record.handedOverAt)
    && (record.status !== 'COMPLETED' || remaining <= 0);
  return (
    <div className="container page">
      <RepairAssistantSplit title="Repair & warranty support" onDataChanged={refreshAll} pendingReturnRepairIds={pendingReturnRepairIds}>
        {error && <p className="form-error" role="alert">{error}</p>}
        {message && <p className="form-success" role="status">{message}</p>}
        {isCustomer && (
          <form className="profile-form" onSubmit={(event) => void submit(event)}>
            <h2>Create a request</h2>
            <label>Registered device<select required value={variantId} onChange={(event) => setVariantId(event.target.value)}><option value="">Select your device</option>{units.filter((unit) => unit.variantId).map((unit) => <option key={unit.unitId} value={unit.unitId}>{unit.serialNumber} · {unit.status}</option>)}</select></label>
            {units.filter(u=>String(u.unitId)===variantId).map(u=><AccountProduct key={u.unitId} product={catalog.get(u.variantId??-1)} fallback={u.serialNumber}/>)}
            <label>Condition<input required value={condition} onChange={(event) => setCondition(event.target.value)} /></label>
            <label>Description<textarea required rows={5} value={description} onChange={(event) => setDescription(event.target.value)} /></label>
            <button className="btn btn--primary" disabled={saving || !customerId || !units.some((unit) => unit.variantId)}>{saving ? 'Submitting...' : 'Submit request'}</button>
            {!units.length && <p role="status">No registered devices are available for a repair request.</p>}
          </form>
        )}
        <section className="account-section">
          <h2>Repair history</h2>
          {items.length ? (
            <AccountTable columns={['Request','Device','Issue','Status','Actions']}>
              {items.flatMap(item=>item.items.map(repair=><tr key={repair.repairId}>
                <td>#{item.requestId}<small>Repair #{repair.repairId}</small><small>{accountTime(item.createdAt)}</small></td>
                <td><AccountProduct product={catalog.get(repair.variantId)} fallback={'Device #'+repair.variantId}/><small>{units.find(u=>u.unitId===repair.unitId)?.serialNumber}</small></td>
                <td>{item.description}<small>{repair.condition}</small></td>
                <td><StatusBadge value={repair.status}/></td>
                <td><button type="button" className="btn btn--ghost" onClick={()=>setSelectedRepairId(repair.repairId)}>View repair</button></td>
              </tr>))}
            </AccountTable>
          ) : <p>No repair requests yet.</p>}
        </section>
        {detailError && <p className="form-error" role="alert">{detailError}</p>}
        {record && (
          <section className="account-section">
            <h2>Repair #{record.repairId}</h2>
            {items.flatMap(r=>r.items).filter(i=>i.repairId===record.repairId).map(i=><AccountProduct key={i.repairId} product={catalog.get(i.variantId)} fallback={'Device #'+i.variantId}/>)}
            <p>Status: <StatusBadge value={record.status}/></p>
            <p>Classification: {record.type ?? 'Pending diagnosis'}</p>
            <p>Diagnosis: {record.diagnosis ?? 'Pending technician diagnosis'}</p>
            {record.cost !== null && <p>Quoted cost: {money(Number(record.cost))}</p>}
            {record.repairResult && <p>Result: {record.repairResult}</p>}
            {isCustomer && record.status === 'WAITING_FOR_CUSTOMER_APPROVAL' && (
              <div>
                <button className="btn btn--primary" disabled={saving} onClick={() => void decide('APPROVE')}>Approve quotation</button>{' '}
                <button className="btn btn--ghost" disabled={saving} onClick={() => void decide('REJECT')}>Reject quotation</button>
              </div>
            )}
            {isCustomer && remaining > 0 && (record.status === 'REPAIRING' || record.status === 'COMPLETED') && (
              <button className="btn btn--primary" disabled={saving} onClick={() => void pay()}>Pay remaining {money(remaining)}</button>
            )}
            {canTechnicianHandover && (
              <div>
                <button className="btn btn--primary" disabled={saving} onClick={() => void confirmReturned()}>
                  {saving ? 'Confirming...' : 'Confirm device handover'}
                </button>
                <p><small>The customer will be asked to confirm receipt. Receipt will be confirmed automatically after 24 hours.</small></p>
              </div>
            )}
            {!isCustomer && isReturnableRecord && record.handedOverAt && (
              <p><small>Handover confirmed at {accountTime(record.handedOverAt)} — waiting for the customer to confirm receipt. Receipt will be confirmed automatically after 24 hours.</small></p>
            )}
            {isCustomer && isReturnableRecord && !record.handedOverAt && (
              <p><small>You can confirm receipt once the technician confirms the handover at the counter.</small></p>
            )}
            {canCustomerConfirmReturn && (
              <div>
                <button className="btn btn--primary" disabled={saving} onClick={() => void confirmReturned()}>
                  {saving ? 'Confirming...' : 'Confirm device receipt'}
                </button>
                <p><small>The technician confirmed the handover. If you do not confirm receipt within 24 hours, the system will confirm it automatically.</small></p>
              </div>
            )}
            <h3>Status history</h3>
            {history.length ? (
              <ol className="timeline">
                {history.map((entry) => (
                  <li key={entry.historyId}>
                    <strong>{entry.status}</strong>
                    <span>{accountTime(entry.createdAt)}{entry.note ? ` · ${entry.note}` : ''}</span>
                  </li>
                ))}
              </ol>
            ) : <p>No status history yet.</p>}
          </section>
        )}
      </RepairAssistantSplit>
    </div>
  );
}
