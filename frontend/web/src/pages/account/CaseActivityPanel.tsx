import { accountTime } from './accountTime';
import { useState } from 'react';
import { call, type CaseActivity } from '../../api/workflows';

export default function CaseActivityPanel({id, open, staff}: {id:number; open:boolean; staff:boolean}) {
  const [data,setData] = useState<CaseActivity>();
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  async function load(form?: HTMLFormElement) {
    setBusy(true);
    setError('');
    try {
      const fields = form && new FormData(form);
      setData(await call<CaseActivity>('sales','/payment-cases/'+id+'/activity',fields?'POST':'GET',
        fields ? {action:fields.get('action'),body:fields.get('body')} : undefined));
      form?.reset();
    } catch(e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }
  const line = data?.lines[0];
  return <details onToggle={e=>{if(e.currentTarget.open) void load();}}>
    <summary>Case #{id} · Activity & evidence</summary>
    {error && <p role="alert">{error}</p>}
    {line && <p>Item #{line.order_item_id} × {line.quantity} · {line.disposition}</p>}
    {data?.notes.map((n,index)=><p key={index}><strong>{n.action} · #{n.author_id}</strong> {n.body} <small>{accountTime(n.created_at)}</small></p>)}
    {open && <form className="profile-form" onSubmit={e=>{e.preventDefault();void load(e.currentTarget);}}>
      <label>Action<select name="action">
        <option value="MESSAGE">Message</option><option value="EVIDENCE">Evidence (reference or URL)</option>
        {staff && line?.disposition==='REQUESTED' && <option value="RECEIVED">Confirm receipt</option>}
        {staff && line?.disposition==='RECEIVED' && ['RESTOCK','HOLD','EXCHANGE'].map(x=><option key={x}>{x}</option>)}
      </select></label>
      <label>Note<input required name="body" maxLength={1500}/></label>
      <button className="btn btn--primary" disabled={busy}>Add to history</button>
    </form>}
  </details>;
}
