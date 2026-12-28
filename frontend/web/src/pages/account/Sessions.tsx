import { accountTime } from './accountTime';
import { useState } from 'react';
import { call } from '../../api/workflows';

type Session = {jti:string; expires_at:string};
export default function Sessions() {
  const [items,setItems] = useState<Session[]>([]);
  const [message,setMessage] = useState('');
  async function refresh(id?:string) {
    try {
      if(id) await call('identity','/auth/sessions/'+encodeURIComponent(id),'DELETE');
      setItems(await call<Session[]>('identity','/auth/sessions'));
      setMessage(id?'Refresh revoked. Existing access expires automatically.':'');
    } catch(e) {setMessage((e as Error).message);}
  }
  return <details className="account-section" onToggle={e=>{if(e.currentTarget.open)void refresh();}}>
    <summary>Active sessions</summary>
    <p role="status">{message}</p>
    {items.map(s=><div className="data-row" key={s.jti}>
      <div>Session {s.jti.slice(0,8)}<small>Expires {accountTime(s.expires_at)}</small></div>
      <button className="btn btn--ghost" onClick={()=>void refresh(s.jti)}>Revoke</button>
    </div>)}
  </details>;
}
