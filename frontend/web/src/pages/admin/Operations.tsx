import { StatusBadge, StaffTable, StaffRow } from './StaffTable';
import { DirectoryAdmin } from '../catalog/Directory';
import { useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '../../auth/AuthContext';
import { call } from '../../api/workflows';
import { completeRepair, listServiceRequests, recordDiagnosis, updateRepairStatus, type RepairStatus, type ServiceRequest } from '../../api/repair';
import CaseActivityPanel from '../account/CaseActivityPanel';
import PurchaseOrders from './PurchaseOrders';
import { listStaffOrders, listStaffPayments, updateOrderStatus, updatePaymentStatus, getOrderItems,
  type Order, type OrderItem, type Payment, type PaymentCase } from '../../api/sales';
import '../account/Account.css';

import { getRepairHistory, getRepairRecord, type RepairHistory, type RepairRecord, type RepairItem } from '../../api/repair';
import { accountTime } from '../account/accountTime';
import { money } from './ProductPicker';
import './Operations.css';

const label=(value:string)=>value.toLowerCase().replace(/_/g,' ').replace(/^./,c=>c.toUpperCase());
const actions: Record<RepairStatus,string[]> = {
  RECEIVED:['DIAGNOSING'], DIAGNOSING:['DIAGNOSIS','UNREPAIRABLE'],
  WAITING_FOR_CUSTOMER_APPROVAL:[], REPAIRING:['COMPLETED','UNREPAIRABLE'],
  COMPLETED:['RETURNED'], CANCELLED:['RETURNED'], UNREPAIRABLE:['RETURNED'], RETURNED:[],
};
const names:Record<string,string> = {
  DIAGNOSING:'Take job', DIAGNOSIS:'Send diagnosis and quote', UNREPAIRABLE:'Mark unrepairable',
  COMPLETED:'Complete repair', RETURNED:'Confirm handover',
};

function RepairDetails({item,actor,busy,submit}:{
  item:RepairItem; actor:number; busy:boolean; submit:(e:FormEvent<HTMLFormElement>,id:number)=>void;
}) {
  const [record,setRecord]=useState<RepairRecord>();
  const [history,setHistory]=useState<RepairHistory[]>([]);
  const [error,setError]=useState('');
  const [action,setAction]=useState(actions[item.status][0]);
  const [type,setType]=useState('WARRANTY');
  async function load() {
    setError('');
    try {
      const [detail,events]=await Promise.all([getRepairRecord(item.repairId),getRepairHistory(item.repairId)]);
      setRecord(detail); setHistory(events);
    } catch(e){setError((e as Error).message);}
  }
  useEffect(()=>{void load();},[item.repairId]);
  return <>
    {error ? <p role="alert">{error} <button onClick={load}>Retry</button></p> : !record ? <p>Loading…</p> :
      <div className="ops-detail">
        <p>{record.technicianId?'Technician #'+record.technicianId:'Unassigned'}
          {record.diagnosis && ' · '+record.diagnosis+' · '+money(record.cost??0)}</p>
        {record.repairResult && <p>Result: {record.repairResult}</p>}
        {history.map(h=><p key={h.historyId}><small>{accountTime(h.createdAt)} · #{h.updatedBy}</small> · <StatusBadge value={h.status}/> — {h.note}</p>)}
        {record.status!==item.status ? <p>Repair changed. Refresh the queue.</p> :
          item.status==='RETURNED' ? <p>Device returned.</p> :
          record.handedOverAt || item.handedOverAt ? <p>Awaiting customer confirmation of pickup.</p> :
          !action ? <p>Awaiting customer approval.</p> :
          record.technicianId && record.technicianId!==actor ? <p>Only the assigned technician can update this job.</p> :
          <form className="profile-form" onSubmit={e=>submit(e,item.repairId)}>
            <label>Next action<select name="action" value={action} onChange={e=>setAction(e.target.value)}>
              {actions[item.status].map(a=><option key={a} value={a}>{names[a]}</option>)}
            </select></label>
            {action==='DIAGNOSIS' && <>
              <label>Service<select name="type" value={type} onChange={e=>setType(e.target.value)}><option>WARRANTY</option><option>REPAIR</option></select></label>
              <label>Quote (VND)<input key={type} name="cost" type="number" required min="0" readOnly={type==='WARRANTY'} defaultValue={type==='WARRANTY'?0:''}/></label>
            </>}
            <label>{action==='DIAGNOSIS'?'Diagnosis':action==='COMPLETED'?'Repair result':'Note'}
              <input name="note" pattern=".*\S.*" required={['DIAGNOSIS','COMPLETED','UNREPAIRABLE'].includes(action)}/></label>
            <button disabled={busy} className="btn" data-tone={action==='UNREPAIRABLE'?'danger':['COMPLETED','RETURNED'].includes(action)?'positive':'progress'}>{names[action]}</button>
          </form>}
      </div>}
  </>;
}

type Row = Record<string,string|number>;
const sections = ['Repairs','Orders','Cases','Receiving','Access','Directory'];

function SalesReview({order, payments, busy, save}:{
  order:Order; payments:Payment[]; busy:boolean; save:(task:()=>Promise<unknown>)=>void;
}) {
  const [items,setItems]=useState<OrderItem[]>();
  const [error,setError]=useState('');
  const id=order.orderId;
  const paid=payments.some(p=>['SUCCESS','PAID'].includes(p.status));
  const pending=payments.find(p=>p.status==='PENDING');
  const cod=pending?.method==='COD';
  const processing=order.status==='PROCESSING';
  function action(tone:"positive"|"danger"|"progress",title:string,task:()=>Promise<unknown>,warning='') {
    return <button disabled={busy} className="btn" data-tone={tone} onClick={()=>{
      if(window.confirm(title+' — Order #'+id+' · '+money(order.totalAmount)+'? '+warning)) save(task);
    }}>{title}</button>;
  }
  return <StaffRow title="Order items" cells={[
    <strong>#{id}</strong>,accountTime(order.createdAt),'#'+order.customerId,money(order.totalAmount),
    payments.length ? payments.map(p=><div key={p.paymentId}>#{p.paymentId} · {p.method}<small>{money(p.amount)} · <StatusBadge value={p.status}/></small>{p.paidAt && <small>{accountTime(p.paidAt)}</small>}</div>) : 'Not recorded',
    <><StatusBadge value={order.status}/>
      {pending && !cod && <small>Awaiting provider confirmation. Do not dispatch.</small>}
      {order.status==='CANCELLING' && <small>Waiting for inventory sync.</small>}</>
  ]} onOpen={()=>{
    if(!items) {
      setError('');
      void getOrderItems(id).then(setItems).catch(e=>setError(e.message));
    }
  }} actions={<>
      {order.status==='PENDING' && action('progress','Confirm order',()=>updateOrderStatus(id,'CONFIRMED'))}
      {order.status==='PENDING' && !payments.length && action('danger','Reject order',()=>updateOrderStatus(id,'CANCELLED'),'Release stock.')}
      {order.status==='CONFIRMED' && (paid || cod) && action('progress','Approve for delivery',()=>updateOrderStatus(id,'PROCESSING'))}
      {processing && cod && !paid && pending.amount===order.totalAmount &&
        action('positive','Confirm cash received',()=>updatePaymentStatus(pending.paymentId,'SUCCESS'),'Only confirm after collecting the full amount.')}
      {pending && !paid && (order.status==='CONFIRMED' || (processing && cod)) &&
        action('danger',processing?'Delivery failed':'Reject checkout',()=>updatePaymentStatus(pending.paymentId,processing?'FAILED':'CANCELLED'),
          'Cancel unpaid checkout and return stock. Confirm only if no funds were received and goods are back in stock.')}
      {processing && paid && action('positive','Complete order',()=>updateOrderStatus(id,'COMPLETED'),'Confirm the customer received the goods.')}
    </>}>
    {items ? <StaffTable columns={['Variant','Quantity','Unit price','Subtotal']}>
      {items.map(i=><tr key={i.orderItemId}><td>#{i.variantId}</td><td>{i.quantity}</td><td>{money(i.unitPrice)}</td><td>{money(i.subtotal)}</td></tr>)}
    </StaffTable> : error || 'Loading…'}
  </StaffRow>;
}
export default function Operations() {
  const {user} = useAuth();
  const [section,setSection] = useState('Repairs');
  const [query,setQuery]=useState('');
  const [status,setStatus]=useState('');
  const [failed,setFailed]=useState(false);
  const [busy,setBusy] = useState(false);
  const [notice,setNotice] = useState('');
  const [repairs,setRepairs] = useState<ServiceRequest[]>([]);
  const [cases,setCases] = useState<PaymentCase[]>([]);
  const [orders,setOrders]=useState<Order[]>([]);
  const [payments,setPayments]=useState<Payment[]>([]);
  const [users,setUsers] = useState<Row[]>([]);
  const [roles,setRoles] = useState<Row[]>([]);
  const [permissions,setPermissions] = useState<Row[]>([]);
  const [assigned,setAssigned] = useState<Row[]>([]);
  const [role,setRole] = useState('');
  const [operations,setOperations] = useState<Record<number,Row[]>>({});
  const admin=user?.roleId===1;
  async function reload(tab:string) {
    if(tab==='Orders') {
      const [sales,receipts]=await Promise.all([listStaffOrders(),listStaffPayments()]);
      setOrders(sales); setPayments(receipts);
    }
    if(tab==='Repairs') setRepairs(await listServiceRequests());
    if(tab==='Cases') setCases(await call<PaymentCase[]>('sales','/payment-cases'));
    if(tab==='Access') {
      setUsers(await call<Row[]>('identity','/users'));
      setRoles(await call<Row[]>('identity','/roles'));
      setPermissions(await call<Row[]>('identity','/permissions'));
    }
  }
  async function run(task:()=>Promise<unknown>, refresh=false) {
    setBusy(true); setNotice(''); setFailed(false);
    try { await task();
      if(refresh) {
        try { await reload(section); setStatus(''); setNotice('Changes saved.'); }
        catch { setFailed(true); setNotice('Changes saved. Refresh to load the latest data.'); }
      } }
    catch(e) {setFailed(true);setNotice((e as Error).message);}
    finally {setBusy(false);}
  }
  useEffect(()=>{if(user && [1,2,3].includes(user.roleId)) void run(()=>reload(section));},[section,user?.userId,user?.roleId]);
  if(!user || ![1,2,3].includes(user.roleId)) return <p>Staff access required.</p>;
  const actor=user.userId;
  const queue=section==='Repairs'||section==='Cases'||section==='Orders';
  const allJobs=repairs.flatMap(r=>r.items.map(item=>({r,item})));
  const rows=section==='Repairs'?allJobs.map(job=>job.item):section==='Orders'?orders:cases;
  const matches=(state:string,fields:unknown[])=>(!status||status===state)&&fields.join(' ').toLowerCase().includes(query.trim().toLowerCase());
  const jobs=allJobs.filter(({r,item})=>matches(item.status,[item.repairId,r.requestId,r.customerId,item.variantId,item.unitId,r.description,item.condition]));
  const filteredCases=cases.filter(c=>matches(c.status,[c.caseId,c.orderId,c.type,c.reason]));
  const byOrder=new Map<number,Payment[]>();
  for(const p of payments) {
    if(!byOrder.has(p.orderId)) byOrder.set(p.orderId,[]);
    byOrder.get(p.orderId)!.push(p);
  }
  const salesRows=orders.filter(o=>matches(o.status,['#'+o.orderId,o.customerId,
    ...(byOrder.get(o.orderId)??[]).flatMap(p=>[p.method,p.status,p.paymentId])]));
  const count=section==='Orders'?salesRows.length:section==='Repairs'?jobs.length:filteredCases.length;
  function repair(e:FormEvent<HTMLFormElement>,id:number) {
    e.preventDefault();
    const f=new FormData(e.currentTarget);
    const action=String(f.get('action')), note=String(f.get('note')).trim();
    void run(()=>{
      if(action==='DIAGNOSIS') return recordDiagnosis(id,actor,note,f.get('type')==='WARRANTY'?'WARRANTY':'REPAIR',Number(f.get('cost')));
      if(action==='COMPLETED') return completeRepair(id,actor,note);
      return updateRepairStatus(id,actor,action as RepairStatus,note);
    },true);
  }
  function sync(id:number,retry=false) {
    void run(async()=>{
      const rows=await call<Row[]>('sales','/payment-cases/'+id+'/inventory-operations'+(retry?'/retry':''),retry?'POST':'GET');
      setOperations(old=>({...old,[id]:rows}));
    });
  }
  function access(path:string,method:string,data?:object) {
    void run(async()=>{
      await call('identity',path,method,data);
      if(method==='DELETE' && path==='/roles/'+role){setRole('');setAssigned([]);}else if(role) setAssigned(await call<Row[]>('identity','/roles/'+role+'/permissions'));
    },true);
  }
  return <div className="account-area ops"><div className="container page"><div className="account-content">
    <h1 className="page__title">Staff workspace</h1>
    <nav className="ops-tabs" aria-label="Workspace">
      {sections.slice(0,admin?6:4).map(tab=>
        <button key={tab} disabled={busy} aria-current={tab===section?'page':undefined}
          onClick={()=>{setSection(tab);setQuery('');setStatus('');setNotice('');}}>{tab}</button>)}
    </nav>
    {queue && <div className="ops-tools">
      <strong>{section} · {count} of {rows.length}</strong>
      <input type="search" aria-label="Search queue" placeholder={section==='Orders'?'Order, customer, payment or method':section==='Repairs'?'Repair, customer, device or issue':'Case, order, type or reason'} value={query} onChange={e=>setQuery(e.target.value)}/>
      <select aria-label="Filter by status" value={status} onChange={e=>setStatus(e.target.value)}>
        <option value="">All statuses</option>
        {[...new Set(rows.map(row=>row.status))].map(value=><option key={value} value={value}>{label(value)}</option>)}
      </select>
      <button className="btn btn--ghost" disabled={busy} onClick={()=>void run(()=>reload(section))}>Refresh</button>
    </div>}
    {busy && <p role="status">Working…</p>}{notice && <p role="alert">{notice}</p>}
    {section==='Orders' && <StaffTable key={JSON.stringify([section,query,status])} columns={['Order','Created','Customer','Total','Payment','Status','Actions']}>{salesRows.map(order=><SalesReview key={order.orderId} order={order}
      payments={byOrder.get(order.orderId)??[]} busy={busy} save={task=>void run(task,true)}/>)}</StaffTable>}
    {queue && !busy && !failed && !count &&
      <section className="account-section">{rows.length ? <>No matches.<button className="btn btn--ghost" onClick={()=>{setQuery('');setStatus('');}}>Clear filters</button></> : 'No '+section.toLowerCase()+' in this queue.'}</section>}
    {section==='Repairs' && <StaffTable key={JSON.stringify([section,query,status])} columns={['Repair','Request','Customer','Device','Issue','Status','Actions']}>
      {jobs.map(({r,item})=><StaffRow key={item.repairId} title="Details & actions" cells={[
        <strong>#{item.repairId}</strong>,<>#{r.requestId}<small>{accountTime(r.createdAt)}</small></>,'#'+r.customerId,
        <>Variant #{item.variantId}{item.unitId && <small>Unit #{item.unitId}</small>}</>,
        <>{r.description}<small>{item.condition}</small></>,<StatusBadge value={item.status}/>
      ]}>
        <RepairDetails key={item.status+String(item.handedOverAt)} item={item} actor={actor} busy={busy} submit={repair}/>
      </StaffRow>)}
    </StaffTable>}
    {section==='Cases' && <StaffTable key={JSON.stringify([section,query,status])} columns={['Case','Order','Type','Amount','Reason','Status','Actions']}>
      {filteredCases.map(c=><StaffRow key={c.caseId} title="Review case" cells={[
        <><strong>#{c.caseId}</strong><small>{accountTime(c.createdAt)}</small></>,'#'+c.orderId,label(c.type),money(c.amount),
        <>{c.reason}{c.decisionReason && <small>Decision: {c.decisionReason}</small>}</>,<StatusBadge value={c.status}/>
      ]}>
      <CaseActivityPanel id={c.caseId} staff open={['REQUESTED','PENDING'].includes(c.status)}/>
      {['REQUESTED','PENDING'].includes(c.status) && <form className="inline-form" onSubmit={e=>{
        e.preventDefault();const f=new FormData(e.currentTarget);
        void run(()=>call('sales','/payment-cases/'+c.caseId+'/approval','PATCH',{approved:f.get('decision')==='Approve',decisionReason:f.get('reason')}),true);
      }}><input name="reason" aria-label="Decision reason" placeholder="Decision reason" required/>
      <select name="decision" required aria-label="Decision"><option value="">Choose decision</option><option value="Reject">Reject</option><option value="Approve">Approve</option></select><button disabled={busy} className="btn btn--primary">Save decision</button></form>}
      <button disabled={busy} className="btn btn--ghost" onClick={()=>sync(c.caseId)}>Check inventory sync</button>
      {operations[c.caseId]?.map(o=><p key={o.operationId}>#{o.operationId} · <StatusBadge value={String(o.status)}/> · {o.lastError}</p>)}
      {operations[c.caseId]?.length===0 && <p>No inventory operations.</p>}
      {c.status==='APPROVED' && !!operations[c.caseId]?.length && <button disabled={busy} className="btn" data-tone="warning" onClick={()=>sync(c.caseId,true)}>Retry inventory sync</button>}
    </StaffRow>)}</StaffTable>}
    {section==='Receiving' && <PurchaseOrders canApprove={user.roleId!==3}/>}
    {section==='Directory' && admin && <DirectoryAdmin/>}
    {section==='Access' && admin && <>
      <section className="account-section"><h2>Users</h2>
        <form className="profile-form" onSubmit={e=>{
          e.preventDefault();
          const form=e.currentTarget;
          const data=new FormData(form);
          const message=String(data.get('message')).trim();
          if(message && window.confirm('Send notification to the selected user?')){
            void run(async()=>{await call('identity','/users/'+data.get('recipient')+'/notifications','POST',{message});form.reset()});
          }
        }}>
          <label>Recipient<select required defaultValue="" name="recipient"><option disabled value="">Choose user</option>{users.map(u=><option key={u.userId} value={u.userId}>{u.username}</option>)}</select></label>
          <label>Notification<textarea required name="message"/></label>
          <button className="btn btn--primary" disabled={busy}>Send notification</button>
        </form>
        <StaffTable columns={['User ID','Username','Email','Role']}>
          {users.map(u=><tr key={u.userId}><td>#{u.userId}</td><td>{u.username}</td><td>{u.email}</td><td>{roles.find(r=>r.roleId===u.roleId)?.roleName??'#'+u.roleId}</td></tr>)}
        </StaffTable>
        <form className="profile-form" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);access('/users','POST',{username:f.get('username'),email:f.get('email'),password:f.get('password'),roleId:Number(f.get('role'))});e.currentTarget.reset();}}>
          <label>Username<input name="username" required/></label><label>Email<input name="email" type="email" required/></label>
          <label>Password<input name="password" type="password" required minLength={8}/></label>
          <label>Role<select name="role" required defaultValue=""><option disabled value="">Choose role</option>{roles.map(r=><option key={r.roleId} value={r.roleId}>{r.roleName}</option>)}</select></label>
          <button disabled={busy} className="btn btn--primary">Create user</button>
        </form>
      </section>
      <section className="account-section"><h2>Roles & permissions</h2>
        {['role','permission'].map(k=><form className="inline-form" key={k} onSubmit={e=>{e.preventDefault();access('/'+k+'s','POST',{[k+'Name']:new FormData(e.currentTarget).get('name')});}}>
          <input name="name" required placeholder={'New '+k+' name'} aria-label={k+' name'}/><button disabled={busy} className="btn btn--ghost">Create {k}</button></form>)}
        {(['role','permission'] as const).map(kind=><details key={kind}>
          <summary>Manage {kind}s</summary>
          <StaffTable columns={['ID','Name','Actions']}>{(kind==='role'?roles:permissions).map(row=>{
            const id=row[kind+'Id'], field=kind+'Name', path='/'+kind+'s/'+id;
            return <tr key={id+':'+row[field]}><td>#{id}</td><td><form id={kind+'-'+id} className="inline-form" onSubmit={e=>{
              e.preventDefault();
              const value=String(new FormData(e.currentTarget).get('name')).trim();
              if(value) access(path,'PUT',{[field]:value});
            }}>
              <input required aria-label={kind+' #'+id} name="name" defaultValue={row[field]}/></form></td><td><div className="staff-actions">
              <button className="btn" data-tone="positive" disabled={busy} form={kind+'-'+id}>Save</button>
              <button type="button" className="btn" data-tone="danger" disabled={busy} onClick={()=>{
                if(window.confirm('Delete '+kind+' '+row[field]+'?')) access(path,'DELETE');
              }}>Delete</button>
            </div></td></tr>
          })}</StaffTable>
        </details>)}
        <select aria-label="Edit role permissions" disabled={busy} value={role} onChange={e=>{const id=e.target.value;setRole('');setAssigned([]);void run(async()=>{setAssigned(await call<Row[]>('identity','/roles/'+id+'/permissions'));setRole(id);});}}>
          <option value="" disabled>Choose a role</option>{roles.map(r=><option key={r.roleId} value={r.roleId}>{r.roleName}</option>)}</select>
        {role && <StaffTable key={role} columns={['Permission','Assigned','Actions']}>{permissions.map(p=>{const has=assigned.some(a=>a.permissionId===p.permissionId);return <tr key={p.permissionId}><td>{p.permissionName}</td><td><StatusBadge value={has?'Yes':'No'}/></td><td><button data-tone={has?'danger':'positive'} className="btn btn--ghost" disabled={busy} onClick={()=>access('/roles/'+role+'/permissions/'+p.permissionId,has?'DELETE':'PUT')}>{has?'Remove':'Grant'}</button></td></tr>})}</StaffTable>}
      </section>
    </>}
  </div></div></div>;
}
