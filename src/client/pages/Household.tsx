import { useState } from 'react';
import type { Me } from '../App';
import { api, useAction, useApi } from '../api';
import { ConfirmButton, ErrorText, LinkBox, Loading } from '../components/ui';

interface Household {
  name: string; timeZone: string;
  members: { id: number; name: string; email: string; isOwner: boolean }[];
  invites: { id: number; expiresAt: string }[];
}
const when = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'long', day: 'numeric' });

export function HouseholdPage({ me, refresh }: { me: Me; refresh: () => Promise<void> }) {
  const { data, error, reload } = useApi<Household>('/household');
  const action = useAction();
  const [invite, setInvite] = useState<{ id: number; token: string }>();
  const [reset, setReset] = useState<{ memberId: number; token: string }>();
  const isOwner = !!me.household?.isOwner;
  if (!data) return <><h1>Household</h1><Loading error={error} retry={reload} /></>;
  const act = (work: () => Promise<unknown>) => action.run(async () => { await work(); await reload(); });

  return (
    <div className="column">
      <h1>{data.name}</h1>
      <p className="muted">Time zone: {data.timeZone.replaceAll('_', ' ')}</p>
      <ErrorText>{action.error}</ErrorText>
      <section>
        <h2>People</h2>
        <ul className="rows">{data.members.map((m) => (
          <li key={m.id}>
            <div><strong>{m.name}</strong>{m.isOwner && <span className="tag">Owner</span>}<br /><span className="muted">{m.email}</span></div>
            {isOwner && m.id !== me.user.id && (
              <div className="actions">
                <button disabled={action.busy} onClick={() => act(async () => {
                  setReset({ memberId: m.id, ...(await api<{ token: string }>('POST', `/household/members/${m.id}/reset-link`)) });
                })}>Reset password</button>
                <ConfirmButton label="Remove" question={`Remove ${m.name} from the household?`} confirm="Remove" busy={action.busy}
                  onConfirm={() => act(() => api('DELETE', `/household/members/${m.id}`))} />
              </div>
            )}
            {reset?.memberId === m.id && <div className="wide">
              <LinkBox key={reset.token} label="Password reset link" path={`/reset/${reset.token}`} />
              <p className="muted">Send this to {m.name}. It works once, for 24 hours, and isn’t shown again.</p>
            </div>}
          </li>
        ))}</ul>
      </section>
      {isOwner && (
        <section>
          <h2>Invite people</h2>
          <p>Anyone with an invite link can join and edit everything in this household. Links last 7 days.</p>
          {invite && data.invites.some((i) => i.id === invite.id) && <>
            <LinkBox key={invite.id} label="Invite link" path={`/join/${invite.token}`} />
            <p className="muted">Copy it now. It isn’t shown again.</p>
          </>}
          <button className="primary" disabled={action.busy} onClick={() => act(async () => setInvite(await api('POST', '/household/invites')))}>Create invite link</button>
          {data.invites.length > 0 && <>
            <h3>Active links</h3>
            <ul className="rows">{data.invites.map((i) => (
              <li key={i.id}><span>Expires {when(i.expiresAt)}</span>
                <button aria-label={`Revoke link expiring ${when(i.expiresAt)}`} disabled={action.busy} onClick={() => act(() => api('DELETE', `/household/invites/${i.id}`))}>Revoke</button></li>
            ))}</ul>
          </>}
        </section>
      )}
      <section>
        <h2>Your account</h2>
        <p>Signed in as {me.user.name} ({me.user.email})</p>
        <button disabled={action.busy} onClick={() => action.run(async () => { await api('POST', '/logout'); await refresh(); })}>Sign out</button>
      </section>
    </div>
  );
}
