'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect } from 'react';
import { useSession } from '@/components/providers/session-provider';
import { useWallet } from '@/components/providers/wallet-provider';
import { NEXT_PARAM, safeNextPath, SIGN_IN_PARAM } from '@/lib/auth/route-guard';

/** The prompt's button label for the sign-in step in progress. */
function signInLabel(session: ReturnType<typeof useSession>): string {
  if (session.signInStep === 'connecting') return 'Connecting...';
  if (session.signInStep === 'signing') return 'Approve in your wallet...';
  if (session.isSigningIn) return 'Signing in...';
  return 'Sign in';
}

/**
 * Sign-in help under the header. Shown when:
 * - proxy.ts sent the visitor here (`?signin=1&next=/profile`) because the
 *   page they asked for needs a signed-in wallet; it offers sign-in, then
 *   returns them to that page;
 * - a phone wallet app (WalletConnect) is waiting to approve the sign-in,
 *   with a link that opens the app;
 * - connecting or signing in failed, so the reason is readable on a phone
 *   too (the header button's tooltip isn't).
 */
export function SignInPrompt() {
  const params = useSearchParams();
  const pathname = usePathname() ?? '/';
  const router = useRouter();
  const session = useSession();
  const wallet = useWallet();
  const requested = params?.get(SIGN_IN_PARAM) === '1';
  const next = safeNextPath(params?.get(NEXT_PARAM));
  const error = session.error ?? wallet.error;
  const waitingOnApp = session.signInStep === 'signing' ? session.walletApp : null;

  useEffect(() => {
    if (!requested || session.status !== 'signed-in') return;
    router.replace(next ?? pathname);
  }, [requested, session.status, next, pathname, router]);

  if (session.status === 'signed-in') return null;
  if (!requested && !error && !waitingOnApp) return null;

  const dismiss = () => {
    session.clearError();
    wallet.clearError();
  };
  return (
    <div className="sign-in-prompt" role="status">
      {waitingOnApp ? (
        <p>Open {waitingOnApp.name} to approve the sign-in.</p>
      ) : requested ? (
        <p>
          {next
            ? 'Sign in with your wallet to open that page.'
            : 'Sign in with your wallet to continue.'}
        </p>
      ) : null}
      {waitingOnApp?.href ? (
        <a className="wallet-button" href={waitingOnApp.href}>
          Open {waitingOnApp.name}
        </a>
      ) : requested || error ? (
        <button
          type="button"
          className="wallet-button"
          disabled={session.status === 'loading' || session.isSigningIn || wallet.isConnecting}
          onClick={() => void session.signIn()}
        >
          {error && !requested && !session.isSigningIn ? 'Try again' : signInLabel(session)}
        </button>
      ) : null}
      {error ? (
        <p className="sign-in-error">
          {error}{' '}
          {!requested ? (
            <button type="button" className="sign-in-dismiss" onClick={dismiss}>
              Dismiss
            </button>
          ) : null}
        </p>
      ) : null}
    </div>
  );
}
