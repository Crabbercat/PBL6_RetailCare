import { useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { login } from '../../api/identity';
import { useAuth } from '../../auth/AuthContext';

export default function Login() {
  const navigate = useNavigate(); const location = useLocation(); const { signIn } = useAuth();
  const [username, setUsername] = useState(''); const [password, setPassword] = useState(''); const [error, setError] = useState(''); const [saving, setSaving] = useState(false);
  const submit = async (event: FormEvent) => { event.preventDefault(); setSaving(true); setError(''); try { signIn(await login(username, password)); navigate((location.state as { from?: string } | null)?.from ?? '/'); } catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to sign in'); } finally { setSaving(false); } };
  return <><div className="auth-switch"><Link to="/auth/login" className="is-active">Sign in</Link><Link to="/auth/register">Create account</Link></div><h2 className="auth-title">Welcome back</h2><p className="auth-subtitle">Sign in to continue to your RetailCare account.</p><form className="auth-form" onSubmit={submit}><label className="auth-field">Username<input required value={username} onChange={(event) => setUsername(event.target.value)} autoComplete="username" /></label><label className="auth-field">Password<input required type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" /></label>{error && <p className="auth-error" role="alert">{error}</p>}<button className="btn btn--primary auth-submit" disabled={saving}>{saving ? 'Signing in...' : 'Sign in'}</button></form><p className="auth-note"><Link to="/auth/password">Forgot password?</Link></p><p className="auth-note">New to RetailCare? <Link to="/auth/register">Create an account</Link></p></>;
}
