import { StaffTable as AccountTable, StatusBadge } from '../admin/StaffTable';
import { Bell } from 'lucide-react';
import { accountTime } from './accountTime';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { notificationTarget, deleteNotification, listNotifications, markNotificationRead, type Notification as UserNotification } from '../../api/notifications';
import { useAuth } from '../../auth/AuthContext';

const formatTime = accountTime;

export default function Notifications() {
  const { user } = useAuth();
  const [onlyUnread, setOnlyUnread] = useState(false);
  const [items, setItems] = useState<UserNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionId, setActionId] = useState<number | null>(null);

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true); setError('');
    try { setItems(await listNotifications(user.userId)); }
    catch (e) { setError(e instanceof Error ? e.message : 'Unable to load notifications'); }
    finally { setLoading(false); }
  }, [user]);

  useEffect(() => { void load(); }, [load]);

  const markRead = async (item: UserNotification) => {
    setActionId(item.notificationId); setError('');
    try {
      const updated = await markNotificationRead(item.notificationId);
      setItems((current) => current.map((candidate) => candidate.notificationId === updated.notificationId ? updated : candidate));
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to mark notification as read'); }
    finally { setActionId(null); window.dispatchEvent(new Event('notifications-changed')); }
  };

  async function markAll(){
    setActionId(-1); setError('');
    const pending=items.filter(n=>!n.isRead);
    const done=new Set<number>();
    async function worker(){
      for(let item=pending.shift();item;item=pending.shift()){
        try { await markNotificationRead(item.notificationId); done.add(item.notificationId); }
        catch { setError('Some messages could not be marked read. Please retry.'); }
      }
    }
    await Promise.all(Array.from({length:4},worker));
    setItems(rows=>rows.map(n=>done.has(n.notificationId)?{...n,isRead:true}:n));
    setActionId(null);
    window.dispatchEvent(new Event('notifications-changed'));
  }

  const remove = async (item: UserNotification) => {
    if (!window.confirm('Delete this notification?')) return;
    setActionId(item.notificationId); setError('');
    try {
      await deleteNotification(item.notificationId);
      setItems((current) => current.filter((candidate) => candidate.notificationId !== item.notificationId));
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to delete notification'); }
    finally { setActionId(null); window.dispatchEvent(new Event('notifications-changed')); }
  };

  if (!user) return <div className="container page"><p>Please sign in to view notifications.</p><Link to="/login" className="btn btn--primary">Sign in</Link></div>;

  const unread = items.filter((item) => !item.isRead).length;
  const visible = onlyUnread ? items.filter(item => !item.isRead) : items;
  return <div className="container page">
    <h1 className="page__title">Notifications</h1>
    <div className="inbox-filter" role="group" aria-label="Filter notifications">
      <button aria-pressed={!onlyUnread} onClick={() => setOnlyUnread(false)}>All</button>
      <button aria-pressed={onlyUnread} onClick={() => setOnlyUnread(true)}>Unread ({unread})</button>
      <button disabled={!unread || actionId!==null} onClick={markAll}>{actionId===-1?'Updating…':'Mark all as read'}</button>
    </div>
    {error && <p className="form-error" role="alert">{error}</p>}
    {loading ? <p role="status">Loading notifications…</p> : visible.length ? <AccountTable key={String(onlyUnread)} columns={['Status','Message','Received','Actions']}>
      {visible.map(item=>{const target=notificationTarget(item.message);return <tr key={item.notificationId}>
        <td><StatusBadge value={item.isRead?'Read':'New'}/></td>
        <td>{target?<Link to={target} onClick={()=>{if(!item.isRead && actionId===null) void markRead(item)}}>{item.message}</Link>:item.isRead?item.message:<strong>{item.message}</strong>}</td>
        <td>{formatTime(item.createdAt)}</td>
        <td><div className="staff-actions">{!item.isRead && <button className="btn btn--ghost btn--sm" disabled={actionId != null} onClick={() => void markRead(item)}>Mark read</button>}<button className="btn btn--ghost btn--sm" disabled={actionId != null} data-tone="danger" onClick={() => void remove(item)}>Delete</button></div></td></tr>})}</AccountTable> : <section className="inbox-empty">
      <Bell size={32} strokeWidth={1.4} aria-hidden />
      <h2>{onlyUnread ? 'No unread notifications' : 'No notifications yet'}</h2>
      <p>{onlyUnread ? 'Switch to All to see earlier messages.' : 'Order updates and repair messages will appear here.'}</p>
    </section>}
  </div>;
}
