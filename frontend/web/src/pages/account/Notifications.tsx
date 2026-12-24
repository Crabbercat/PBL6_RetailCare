import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { deleteNotification, listNotifications, markNotificationRead, type Notification as UserNotification } from '../../api/notifications';
import { useAuth } from '../../auth/AuthContext';

const formatTime = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString('en-US');
};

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
    finally { setActionId(null); }
  };

  const remove = async (item: UserNotification) => {
    if (!window.confirm('Delete this notification?')) return;
    setActionId(item.notificationId); setError('');
    try {
      await deleteNotification(item.notificationId);
      setItems((current) => current.filter((candidate) => candidate.notificationId !== item.notificationId));
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to delete notification'); }
    finally { setActionId(null); }
  };

  if (!user) return <div className="container page"><p>Please sign in to view notifications.</p><Link to="/login" className="btn btn--primary">Sign in</Link></div>;

  const unread = items.filter((item) => !item.isRead).length;
  const visible = onlyUnread ? items.filter(item => !item.isRead) : items;
  return <div className="container page">
    <h1 className="page__title">Notifications{!loading && <span className="status-pill">{unread} unread</span>}</h1>
    <label><input type="checkbox" checked={onlyUnread} onChange={e => setOnlyUnread(e.target.checked)} /> Unread only</label>
    {error && <p className="form-error" role="alert">{error}</p>}
    {loading ? <p role="status">Loading notifications…</p> : visible.length ? <div className="notification-list">{visible.map((item) => <article className={`notification${item.isRead ? '' : ' notification--unread'}`} key={item.notificationId}><div><strong>{item.isRead ? 'Read' : 'New'}</strong><p>{item.message}</p><small>{formatTime(item.createdAt)}</small></div><div>{!item.isRead && <button className="btn btn--ghost btn--sm" disabled={actionId != null} onClick={() => void markRead(item)}>Mark read</button>}<button className="btn btn--ghost btn--sm" disabled={actionId != null} onClick={() => void remove(item)}>Delete</button></div></article>)}</div> : <section className="account-section"><h2>You are all caught up</h2><p>Order updates and repair messages will appear here.</p></section>}
  </div>;
}
