import { useEffect, useState } from 'react';

interface Connection {
  enabled: boolean;
  connected: boolean;
  connecting?: boolean;
  email?: string;
  activeClientId?: string;
  profiles?: { clientId: string; label: string }[];
}

const endpoint = '/api/ai/chatgpt';
const button = 'min-h-12 rounded-lg border border-slate-300 px-4 py-2 font-medium';
const callbackMessage: Record<string, string> = {
  connected: 'Your ChatGPT account is connected.',
  cancelled: 'ChatGPT sign-in was cancelled.',
  plan_permission_required: 'Approve ChatGPT plan usage to use this provider.',
  invalid_grant: 'The authorization expired. Sign in again.',
  keyring_unavailable: 'Unlock your operating system credential store and sign in again.',
};

async function readResult<T>(response: Response): Promise<T> {
  const body = await response.json();
  if (!response.ok) throw new Error(body.error || 'Could not contact the local ChatGPT connection.');
  return body as T;
}

export function ChatGptAccount() {
  const [session, setSession] = useState<Connection>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    const url = new URL(window.location.href);
    const callback = url.searchParams.get('chatgpt');
    if (callback) {
      setMessage(callbackMessage[callback] || 'ChatGPT sign-in could not finish. Try again.');
      url.searchParams.delete('chatgpt');
      window.history.replaceState(window.history.state, '', url);
    }
    void fetch(`${endpoint}/session`, { cache: 'no-store', signal: controller.signal })
      .then(readResult<Connection>)
      .then(setSession)
      .catch(error => { if (!controller.signal.aborted) setMessage(error.message); });
    return () => controller.abort();
  }, []);

  const signIn = async (clientId?: string) => {
    setBusy(true);
    setMessage('Opening ChatGPT…');
    try {
      const result = await readResult<{ authorizationUrl: string }>(await fetch(`${endpoint}/sign-in`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clientId }),
      }));
      const destination = new URL(result.authorizationUrl);
      if (destination.origin !== 'https://auth.openai.com' || destination.pathname !== '/api/accounts/authorize') {
        throw new Error('The ChatGPT authorization address was unexpected.');
      }
      window.location.assign(destination);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not start ChatGPT sign-in.');
      setBusy(false);
    }
  };

  const clear = async (action: 'cancel' | 'sign-out') => {
    setBusy(true);
    try {
      const response = await fetch(`${endpoint}/${action}`, { method: 'POST' });
      if (response.status === 204) {
        setMessage('ChatGPT sign-in was cancelled.');
      } else {
        const { revoked } = await readResult<{ revoked: boolean }>(response);
        setMessage(revoked ? 'Signed out of ChatGPT.' : 'Signed out on this computer. Remove Vaani Board in ChatGPT Settings to revoke remote access.');
      }
      setSession(await readResult<Connection>(await fetch(`${endpoint}/session`, { cache: 'no-store' })));
      window.dispatchEvent(new Event('vaani:ai-health-changed'));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not change the ChatGPT connection.');
    } finally { setBusy(false); }
  };

  return (
    <section aria-label="ChatGPT account" className="space-y-3 rounded-xl border border-slate-300 p-4">
      <h2 className="font-semibold">ChatGPT account</h2>
      <p className="text-sm">Use an eligible ChatGPT plan for classroom generation on this computer.</p>
      {session?.enabled === false && (
        <p className="text-sm">Set <code>CHATGPT_ACCOUNT_ENABLED=true</code> in the server <code>.env</code>, then open the board directly on localhost.</p>
      )}
      {session?.enabled && (
        <>
          {session.connected && <p className="text-sm">{session.email ? `Connected as ${session.email}` : 'Connected'} · ChatGPT plan usage enabled</p>}
          <div className="flex flex-wrap gap-2">
            {session.connecting ? (
              <button type="button" className={button} disabled={busy} onClick={() => clear('cancel')}>Cancel sign-in</button>
            ) : (
              <button type="button" className={`${button} bg-slate-950 text-white`} disabled={busy} onClick={() => signIn()}>
                {session.profiles?.length ? 'Connect another ChatGPT account' : 'Continue with ChatGPT'}
              </button>
            )}
            {session.connected && (
              <>
                <a className={button} href="https://chatgpt.com/settings/usage" target="_blank" rel="noreferrer">Manage usage</a>
                <button type="button" className={button} disabled={busy} onClick={() => clear('sign-out')}>Sign out</button>
              </>
            )}
          </div>
          {!session.connecting && session.profiles?.filter(profile => !session.connected || profile.clientId !== session.activeClientId)
            .map(profile => (
              <button key={profile.clientId} type="button" className={`${button} block w-full text-left`} disabled={busy} onClick={() => signIn(profile.clientId)}>
                Continue as {profile.label}
              </button>
            ))}
        </>
      )}
      <p role="status" className="text-sm">{message}</p>
    </section>
  );
}
