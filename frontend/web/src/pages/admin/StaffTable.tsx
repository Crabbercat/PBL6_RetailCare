import './StaffTable.css';
import { Children, useEffect, useRef, useState, type ReactNode } from 'react';

const PAGE_SIZE = 20;

export function StaffTable({columns, children}: {columns:string[]; children:ReactNode}) {
  const rows = Children.toArray(children);
  const [page, setPage] = useState(1);
  const table = useRef<HTMLDivElement>(null);
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const current = Math.min(page, pages);
  const start = (current - 1) * PAGE_SIZE;
  useEffect(() => setPage(p => Math.min(p, pages)), [pages]);

  function goTo(next: number) {
    setPage(next);
    table.current?.scrollIntoView({block:'start'});
  }

  return <div className="staff-grid">
    <div className="staff-scroll" tabIndex={0} ref={table}>
      <table className="staff-table">
        <thead><tr>{columns.map(name=><th scope="col" key={name}>{name}</th>)}</tr></thead>
        <tbody>{rows.slice(start, start + PAGE_SIZE)}</tbody>
      </table>
    </div>
    {pages > 1 && <nav className="staff-pages" aria-label={columns[0]+' pages'}>
      <span aria-live="polite">{start+1}–{Math.min(start+PAGE_SIZE,rows.length)} of {rows.length}</span>
      <button type="button" disabled={current===1} onClick={()=>goTo(current-1)}>Previous</button>
      <select aria-label="Go to page" value={current} onChange={e=>goTo(Number(e.target.value))}>
        {Array.from({length:pages},(_,i)=><option key={i} value={i+1}>Page {i+1} of {pages}</option>)}
      </select>
      <button type="button" disabled={current===pages} onClick={()=>goTo(current+1)}>Next</button>
    </nav>}
  </div>;
}

export function StaffRow({cells, actions, title, children, onOpen}: {
  cells:ReactNode[]; actions?:ReactNode; title:string; children:ReactNode; onOpen?:()=>void;
}) {
  const [open,setOpen]=useState(false);
  return <>
    <tr>{cells.map((cell,i)=><td key={i}>{cell}</td>)}
      <td><div className="staff-actions">{actions}
        <button className="btn btn--ghost" aria-expanded={open} onClick={()=>{
          if(!open) onOpen?.();
          setOpen(!open);
        }}>{open?'Close':title}</button>
      </div></td>
    </tr>
    {open && <tr><td className="staff-expanded" colSpan={cells.length+1}>{children}</td></tr>}
  </>;
}

const tones:Record<string,string> = {
  VERIFIED:'positive', UNVERIFIED:'warning', NEW:'progress', VALID:'positive', SOLD:'positive', SUCCESS:'positive', SUCCEEDED:'positive', PAID:'positive', COMPLETED:'positive',
  APPROVED:'positive', RETURNED:'positive', PUBLISHED:'positive', ACTIVE:'positive', YES:'positive',
  HIDDEN:'warning', INACTIVE:'danger', FAILED:'danger', REJECTED:'danger', CANCELLED:'danger', UNREPAIRABLE:'danger', EXPIRED:'danger',
  PENDING:'warning', REQUESTED:'warning', WAITING_FOR_CUSTOMER_APPROVAL:'warning',
  CANCELLING:'warning', SCHEDULED:'warning', PENDING_APPROVAL:'warning',
  CONFIRMED:'progress', PROCESSING:'progress', RESERVING:'progress', COMMITTING:'progress',
  DIAGNOSING:'progress', REPAIRING:'progress', RECEIVED:'progress', IN_PROGRESS:'progress',
  REFUNDED:'refund', PARTIALLY_REFUNDED:'refund',
};

export function StatusBadge({value}:{value:string}) {
  return <span className="staff-badge" data-tone={tones[value.toUpperCase()]??'neutral'}>
    {value.toLowerCase().replace(/_/g,' ').replace(/^./,c=>c.toUpperCase())}
  </span>;
}
