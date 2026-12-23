import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { identityApiUrl } from '../../api/baseUrls';
import { authFetch } from '../../api/authFetch';
import { apiRequest } from '../../api/apiTransport';

type Mode = 'password' | 'email' | 'phone';
const flows = {
  password: ['Reset password', 'forgot-password', 'reset-password'],
  email: ['Verify email', 'request-email-verification', 'verify-email'],
  phone: ['Verify phone', 'request-phone-verification', 'verify-phone'],
};

export default function Verification({ mode }: { mode: Mode }) {
  const [title, request, confirm] = flows[mode];
  const phone = mode === 'phone';
  const [destination, setDestination] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [message, setMessage] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const newPassword = new FormData(event.currentTarget).get('password');
    const body = !sent ? (phone ? {phone: destination} : {email: destination})
      : phone ? {phone: destination, code} : {token: code.trim(), newPassword};
    setBusy(true);
    setMessage('');
    try {
      const response = await (phone ? authFetch : apiRequest)(identityApiUrl('/auth/' + (sent ? confirm : request)), {
        method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body),
      });
      if (!response.ok) {
        setMessage(response.status === 429 ? 'Wait one minute before requesting another code.'
          : response.status >= 500 ? 'Delivery unavailable. Please try again later.'
          : sent ? 'Invalid or expired code. Try again or request a new code.' : 'Check your details and sign in again if needed.');
        return;
      }
      const result = await response.json();
      if (sent) {
        setDone(true);
        setMessage(mode === 'password' ? 'Password updated. Sign in with your new password.' : 'Verification successful.');
      } else {
        setSent(true);
        setMessage(result.devToken ? 'Sandbox code: ' + result.devToken : phone ? 'Check your SMS. Code valid for 5 minutes.' : 'If the account exists, check your email for the code.');
      }
    } catch { setMessage('Connection error. Please try again.'); }
    finally { setBusy(false); }
  }

  return <>
    <h2 className="auth-title">{title}</h2>
    {!done && <form className="auth-form" onSubmit={submit}>
      <label className="auth-field">{phone ? 'Phone with country code' : 'Email'}
        <input type={phone ? 'tel' : 'email'} placeholder={phone ? '+84912345678' : 'you@example.com'}
          required readOnly={sent} value={destination} onChange={e => setDestination(e.target.value.trim())} />
      </label>
      {sent && <label className="auth-field">Verification code
        <input required autoComplete="one-time-code" value={code} onChange={e => setCode(e.target.value)} />
      </label>}
      {sent && mode === 'password' && <label className="auth-field">New password (at least 8 characters)
        <input name="password" required type="password" minLength={8} autoComplete="new-password" />
      </label>}
      <button className="btn btn--primary auth-submit" disabled={busy}>{busy ? 'Please wait…' : sent ? title : 'Send code'}</button>
      {sent && <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => { setCode(''); setSent(false); setMessage(''); }}>Request another code</button>}
    </form>}
    <p role="status" className="auth-note" style={{overflowWrap:'anywhere'}}>{message}</p>
    <p className="auth-note"><Link to={mode === 'password' ? '/auth/login' : '/profile'}>{mode === 'password' ? 'Back to sign in' : 'My profile'}</Link></p>
  </>;
}
