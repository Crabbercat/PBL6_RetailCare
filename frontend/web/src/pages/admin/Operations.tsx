import { DirectoryAdmin } from '../catalog/Directory';
import { useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '../../auth/AuthContext';
import { call } from '../../api/workflows';
import { completeRepair, listServiceRequests, recordDiagnosis, updateRepairStatus, type RepairStatus, type ServiceRequest } from '../../api/repair';
import CaseActivityPanel from '../account/CaseActivityPanel';
import PurchaseOrders from './PurchaseOrders';
import type { PaymentCase } from '../../api/sales';
import '../account/Account.css';

type Row = Record<string,string|number>;
const sections = ['Repairs','Cases','Receiving','Access','Directory'];
export default function Operations() {
  const {user} = useAuth();
  const [section,setSection] = useState('Repairs');
  const [busy,setBusy] = useState(false);
  const [notice,setNotice] = useState('');
  const [repairs,setRepairs] = useState<ServiceRequest[]>([]);
  const [cases,setCases] = useState<PaymentCase[]>([]);
  const [users,setUsers] = useState<Row[]>([]);
  const [roles,setRoles] = useState<Row[]>([]);
  const [permissions,setPermissions] = useState<Row[]>([]);
  const [assigned,setAssigned] = useState<Row[]>([]);
  const [role,setRole] = useState('');
  const [operations,setOperations] = useState<Record<number,Row[]>>({});
  const admin=user?.roleId===1;
  async function reload(tab:string) {
    if(tab==='Repairs') setRepairs(await listServiceRequests());
    if(tab==='Cases') setCases(await call<PaymentCase[]>('sales','/payment-cases'));
    if(tab==='Access') {
      setUsers(await call<Row[]>('identity','/users'));
      setRoles(await call<Row[]>('identity','/roles'));
      setPermissions(await call<Row[]>('identity','/permissions'));
    }
  }
  async function run(task:()=>Promise<unknown>, refresh=false) {
    setBusy(true); setNotice('');
    try { await task(); if(refresh) { await reload(section); setNotice('Changes saved.'); } }
    catch(e) {setNotice((e as Error).message);}
    finally {setBusy(false);}
  }
  useEffect(()=>{if(user && [1,2,3].includes(user.roleId)) void run(()=>reload(section));},[section]);
  if(!user || ![1,2,3].includes(user.roleId)) return <p>Staff access required.</p>;
  const actor=user.userId;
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
  return <div className="account-area"><div className="container page"><div className="account-content">
    <h1 className="page__title">Staff workspace</h1>
    <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>{sections.slice(0,admin?5:3).map(tab=>
      <button key={tab} disabled={busy} className={'btn '+(tab===section?'btn--primary':'btn--ghost')} onClick={()=>setSection(tab)}>{tab}</button>)}</div>
    {busy && <p role="status">Working…</p>}{notice && <p role="alert">{notice}</p>}
    {section==='Repairs' && <>
      {!busy && !repairs.length && <p>No repair requests.</p>}
      {repairs.flatMap(r=>r.items.map(item=><form key={item.repairId} className="profile-form" onSubmit={e=>repair(e,item.repairId)}>
        <h2>Repair #{item.repairId} · {item.status}</h2><p>{r.description} · {item.condition}</p>
        <label>Next action<select name="action">{['DIAGNOSING','DIAGNOSIS','REPAIRING','UNREPAIRABLE','COMPLETED','RETURNED','CANCELLED'].map(a=><option key={a} value={a}>{a==='DIAGNOSING'?'Take job':a}</option>)}</select></label>
        <label>Diagnosis type<select name="type"><option>WARRANTY</option><option>REPAIR</option></select></label>
        <label>Quoted cost<input name="cost" type="number" min="0" defaultValue="0"/></label>
        <label>Diagnosis, result or note<input name="note" required/></label>
        <button disabled={busy} className="btn btn--primary">Update repair</button>
      </form>))}
    </>}
    {section==='Cases' && cases.map(c=><section key={c.caseId} className="account-section">
      <h2>#{c.caseId} · {c.type} · {c.status}</h2><p>Order #{c.orderId} · {c.amount} · {c.reason}</p>
      <CaseActivityPanel id={c.caseId} staff open={['REQUESTED','PENDING'].includes(c.status)}/>
      {['REQUESTED','PENDING'].includes(c.status) && <form className="inline-form" onSubmit={e=>{
        e.preventDefault();const f=new FormData(e.currentTarget);
        void run(()=>call('sales','/payment-cases/'+c.caseId+'/approval','PATCH',{approved:f.get('decision')==='Approve',decisionReason:f.get('reason')}),true);
      }}><input name="reason" aria-label="Decision reason" placeholder="Decision reason" required/>
      <select name="decision" aria-label="Decision"><option>Reject</option><option>Approve</option></select><button disabled={busy} className="btn btn--primary">Save decision</button></form>}
      <button disabled={busy} className="btn btn--ghost" onClick={()=>sync(c.caseId)}>Check inventory sync</button>
      {operations[c.caseId]?.map(o=><p key={o.operationId}>#{o.operationId} · {o.status} · {o.lastError}</p>)}
      {operations[c.caseId]?.length===0 && <p>No inventory operations.</p>}
      {c.status==='APPROVED' && !!operations[c.caseId]?.length && <button disabled={busy} className="btn btn--ghost" onClick={()=>sync(c.caseId,true)}>Retry inventory sync</button>}
    </section>)}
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
        </form>{users.map(u=><p key={u.userId}>{u.username} · {u.email} · Role #{u.roleId}</p>)}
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
          {(kind==='role'?roles:permissions).map(row=>{
            const id=row[kind+'Id'], field=kind+'Name', path='/'+kind+'s/'+id;
            return <form key={id+':'+row[field]} className="inline-form" onSubmit={e=>{
              e.preventDefault();
              const value=String(new FormData(e.currentTarget).get('name')).trim();
              if(value) access(path,'PUT',{[field]:value});
            }}>
              <input required aria-label={kind+' #'+id} name="name" defaultValue={row[field]}/>
              <button className="btn btn--ghost" disabled={busy}>Save</button>
              <button type="button" className="btn btn--ghost" disabled={busy} onClick={()=>{
                if(window.confirm('Delete '+kind+' '+row[field]+'?')) access(path,'DELETE');
              }}>Delete</button>
            </form>
          })}
        </details>)}
        <select aria-label="Edit role permissions" disabled={busy} value={role} onChange={e=>{const id=e.target.value;setRole('');setAssigned([]);void run(async()=>{setAssigned(await call<Row[]>('identity','/roles/'+id+'/permissions'));setRole(id);});}}>
          <option value="" disabled>Choose a role</option>{roles.map(r=><option key={r.roleId} value={r.roleId}>{r.roleName}</option>)}</select>
        {role && permissions.map(p=>{const has=assigned.some(a=>a.permissionId===p.permissionId);return <button key={p.permissionId} className="btn btn--ghost" disabled={busy} onClick={()=>access('/roles/'+role+'/permissions/'+p.permissionId,has?'DELETE':'PUT')}>{has?'Remove':'Grant'} · {p.permissionName}</button>})}
      </section>
    </>}
  </div></div></div>;
}
