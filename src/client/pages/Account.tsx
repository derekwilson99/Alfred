import { type FormEvent, useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import type { Me } from '../App';
import { api, useAction } from '../api';
import { ErrorText, Field } from '../components/ui';

interface Refresh { refresh: () => Promise<void> }
const values = (e: FormEvent<HTMLFormElement>) => {
  e.preventDefault();
  return Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
};

function AuthForm({ mode, invite, refresh }: Refresh & { mode: 'login' | 'signup'; invite?: string }) {
  const { busy, error, run } = useAction();
  const isNew = mode === 'signup';
  return (
    <form key={mode} onSubmit={(e) => { const body = { ...values(e), ...(isNew && { invite }) }; void run(async () => { await api('POST', `/${mode}`, body); await refresh(); }); }}>
      {isNew && <Field label="Name"><input name="name" autoComplete="name" required maxLength={80} /></Field>}
      <Field label="Email"><input name="email" type="email" autoComplete="email" required /></Field>
      <Field label="Password" hint={isNew ? 'At least 8 characters' : undefined}>
        <input name="password" type="password" autoComplete={isNew ? 'new-password' : 'current-password'} required minLength={isNew ? 8 : undefined} />
      </Field>
      <ErrorText>{error}</ErrorText>
      <button className="primary" disabled={busy}>{isNew ? 'Create account' : 'Sign in'}</button>
    </form>
  );
}

export const SignIn = ({ refresh }: Refresh) => (
  <>
    <h1>Sign in</h1>
    <AuthForm mode="login" refresh={refresh} />
    <p>New here? <Link to="/signup">Create an account</Link></p>
    <p><Link to="/forgot">Forgot your password?</Link></p>
  </>
);

export const SignUp = ({ refresh }: Refresh) => (
  <>
    <h1>Create an account</h1>
    <AuthForm mode="signup" refresh={refresh} />
    <p>Already have one? <Link to="/">Sign in</Link></p>
  </>
);

function SignOut({ refresh }: Refresh) {
  const { busy, run } = useAction();
  return <button disabled={busy} onClick={() => run(async () => { await api('POST', '/logout'); await refresh(); })}>Sign out</button>;
}

export function CheckEmail({ me, refresh }: Refresh & { me: Me }) {
  const { token: invite } = useParams();
  const navigate = useNavigate();
  const { busy, error, run } = useAction();
  const [resent, setResent] = useState(false);
  const { email, confirmationSent, linksArePrinted } = me.user;
  // Moves on by itself once the link is used, even on another device.
  useEffect(() => {
    const check = () => { if (document.visibilityState === 'visible') void refresh(); };
    const timer = setInterval(check, 4000);
    document.addEventListener('visibilitychange', check);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', check); };
  }, [refresh]);
  return (
    <>
      <h1>Check your email</h1>
      {!confirmationSent
        ? <p className="error" role="alert">There’s no working link for {email}. The email couldn’t be sent, or the link expired. Choose “Send again”.</p>
        : linksArePrinted
          ? <p>Email isn’t set up yet, so the confirmation link for <strong>{email}</strong> is printed in the terminal where Alfred is running. Open it to continue.</p>
          : <p>We sent a link to <strong>{email}</strong>. Open it to confirm your address and continue. If it isn’t there in a few minutes, look in your spam folder.</p>}
      <ErrorText>{error}</ErrorText>
      <div role="status">{resent && !error && confirmationSent && <p className="success">Sent again.</p>}</div>
      <div className="actions">
        <button className="primary" disabled={busy} onClick={() => { setResent(false); void run(async () => { await api('POST', '/email-confirmation', { invite }); setResent(true); await refresh(); }); }}>Send again</button>
        <button disabled={busy} onClick={() => run(async () => { await api('DELETE', '/me/unconfirmed'); if (!invite) navigate('/signup', { replace: true }); await refresh(); })}>Use a different email</button>
      </div>
      <SignOut refresh={refresh} />
    </>
  );
}

export function ConfirmEmail({ me, refresh }: Refresh & { me: Me | null }) {
  const { token } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { busy, error, run } = useAction();
  const [done, setDone] = useState(false);
  const invite = params.get('invite');
  const next = invite ? `/join/${encodeURIComponent(invite)}` : '/';
  // In the browser they signed up in, carry straight on.
  useEffect(() => { if (done && me?.user.emailConfirmed) navigate(next, { replace: true }); }, [done, me, next, navigate]);
  if (done) return <><h1>Email confirmed</h1><p>You can go back to where you signed up, or carry on here.</p><Link to={next}>Continue</Link></>;
  return (
    <>
      <h1>Confirm your email</h1>
      <p>One click and your Alfred account is ready.</p>
      <ErrorText>{error}</ErrorText>
      {error && <p>If you’ve already confirmed, just <Link to={next}>continue</Link>. Otherwise, sign in to get a new link.</p>}
      <button className="primary" disabled={busy} onClick={() => run(async () => { await api('POST', '/email-confirmation/confirm', { token }); await refresh(); setDone(true); })}>Confirm email</button>
    </>
  );
}

export function ForgotPassword() {
  const { busy, error, run } = useAction();
  const [sent, setSent] = useState<{ linksArePrinted: boolean }>();
  return (
    <>
      <h1>Forgot your password?</h1>
      {sent ? (
        <p role="status">If that address has an account, we’ve sent a link to choose a new password. {sent.linksArePrinted
          ? 'Email isn’t set up yet, so the link is printed in the terminal where Alfred is running.'
          : 'If it isn’t there in a few minutes, look in your spam folder.'}</p>
      ) : (
        <form onSubmit={(e) => { const body = values(e); void run(async () => setSent(await api('POST', '/password-reset/request', body))); }}>
          <Field label="Email"><input name="email" type="email" autoComplete="email" required /></Field>
          <ErrorText>{error}</ErrorText>
          <button className="primary" disabled={busy}>Send reset link</button>
        </form>
      )}
      <Link to="/">Back to sign in</Link>
    </>
  );
}

export function NewHousehold({ me, refresh }: Refresh & { me: Me }) {
  const { busy, error, run } = useAction();
  const navigate = useNavigate();
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return (
    <>
      <h1>Welcome, {me.user.name}</h1>
      <p>Set up a household to start planning. You can invite the others afterwards.</p>
      <form onSubmit={(e) => {
        const body = { ...values(e), timeZone };
        void run(async () => { await api('POST', '/households', body); navigate('/', { replace: true }); await refresh(); });
      }}>
        <Field label="Household name"><input name="name" required maxLength={80} /></Field>
        <ErrorText>{error}</ErrorText>
        <button className="primary" disabled={busy}>Create household</button>
      </form>
      <p className="muted">Joining an existing household? Open the invite link you were sent.</p>
      <SignOut refresh={refresh} />
    </>
  );
}

export function Join({ me, refresh }: Refresh & { me: Me | null }) {
  const { token } = useParams();
  const navigate = useNavigate();
  const [invite, setInvite] = useState<{ householdName: string }>();
  const [failure, setFailure] = useState('');
  const [mode, setMode] = useState<'signup' | 'login'>('signup');
  const { busy, error, run } = useAction();
  useEffect(() => {
    api<{ householdName: string }>('GET', `/invites/${token}`).then(setInvite, (e: Error) => setFailure(e.message));
  }, [token]);

  if (failure) return <><h1>Invite link</h1><ErrorText>{failure}</ErrorText><Link to="/">Go to Alfred</Link></>;
  if (!invite) return <p className="muted" role="status">Loading…</p>;
  const heading = <h1>Join {invite.householdName}</h1>;
  if (me?.household) return <>{heading}<p>You already belong to {me.household.name}, and can only be in one household.</p><Link to="/">Go to your calendar</Link></>;
  if (me) {
    return (
      <>
        {heading}
        <p>You’re signed in as {me.user.email}.</p>
        <ErrorText>{error}</ErrorText>
        <button className="primary" disabled={busy} onClick={() => run(async () => {
          await api('POST', `/invites/${token}/accept`); navigate('/', { replace: true }); await refresh();
        })}>Join household</button>
      </>
    );
  }
  return (
    <>
      {heading}
      <p>{mode === 'signup' ? 'Create an account to join.' : 'Sign in to join.'}</p>
      <AuthForm mode={mode} invite={token} refresh={refresh} />
      <button className="link" onClick={() => setMode(mode === 'signup' ? 'login' : 'signup')}>
        {mode === 'signup' ? 'I already have an account' : 'I need an account'}
      </button>
    </>
  );
}

export function ResetPassword({ refresh }: Refresh) {
  const { token } = useParams();
  const [done, setDone] = useState(false);
  const { busy, error, run } = useAction();
  if (done) return <><h1>Password changed</h1><p>Sign in with your new password.</p><Link to="/">Go to sign in</Link></>;
  return (
    <>
      <h1>Choose a new password</h1>
      <form onSubmit={(e) => { const body = { token, ...values(e) }; void run(async () => { await api('POST', '/password-reset', body); await refresh(); setDone(true); }); }}>
        <Field label="New password" hint="At least 8 characters"><input name="password" type="password" autoComplete="new-password" required minLength={8} /></Field>
        <ErrorText>{error}</ErrorText>
        <button className="primary" disabled={busy}>Save password</button>
      </form>
    </>
  );
}
