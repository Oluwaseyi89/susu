/**
 * Turns what wallets throw into messages a person can act on. Extension
 * wallets, the wallet kit and WalletConnect each reject differently: plain
 * `{ code, message }` objects, Errors, or WalletConnect's JSON-RPC errors.
 */

/** A wallet failure with a message already fit to show. */
export class WalletError extends Error {
  constructor(
    message: string,
    readonly reason: WalletErrorReason,
  ) {
    super(message);
    this.name = 'WalletError';
  }
}

export type WalletErrorReason =
  | 'rejected'
  | 'timeout'
  | 'session-ended'
  | 'not-ready'
  | 'account-changed'
  | 'no-wallet-on-phone'
  | 'unknown';

export const WALLET_MESSAGES = {
  rejected: 'You declined the request in your wallet.',
  timeout:
    "Your wallet didn't respond in time. Open your wallet app to approve the request, then try again.",
  'session-ended': 'Your wallet connection has ended. Connect your wallet again.',
  'not-ready': 'The wallet connection is still loading. Try again in a moment.',
  'no-wallet-on-phone':
    "Phone browsers can't use wallet extensions, and connecting a wallet app isn't set up on this site yet. Use a desktop browser with Freighter or LOBSTR.",
} as const;

/** The message carried by any thrown value, if it has one. */
export function rawMessage(error: unknown): string | null {
  if (error instanceof Error) return error.message || null;
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message: unknown }).message;
    if (typeof message === 'string' && message) return message;
  }
  if (typeof error === 'string' && error) return error;
  return null;
}

function codeOf(error: unknown): number | null {
  if (error && typeof error === 'object' && 'code' in error) {
    const code = (error as { code: unknown }).code;
    if (typeof code === 'number') return code;
  }
  return null;
}

/** Why a wallet call failed, as far as the error tells. */
export function walletErrorReason(error: unknown): WalletErrorReason {
  if (error instanceof WalletError) return error.reason;
  const message = (rawMessage(error) ?? '').toLowerCase();
  // WalletConnect's "user rejected" (EIP-1193 4001, WalletConnect 5000).
  const code = codeOf(error);
  if (code === 4001 || code === 5000) return 'rejected';
  if (/reject|declin|denied|cancel/.test(message)) return 'rejected';
  if (
    /no walletconnect session|session .*expired|no matching key|session topic doesn't exist|missing or invalid\. record was recently deleted/.test(
      message,
    )
  ) {
    return 'session-ended';
  }
  if (/has not been started yet|not running yet/.test(message)) return 'not-ready';
  if (/expired|timed? ?out/.test(message)) return 'timeout';
  return 'unknown';
}

/** A message to show for a failed wallet call. */
export function walletErrorMessage(
  error: unknown,
  fallback = 'The wallet request failed.',
): string {
  if (error instanceof WalletError) return error.message;
  const reason = walletErrorReason(error);
  if (reason !== 'unknown' && reason !== 'account-changed') return WALLET_MESSAGES[reason];
  return rawMessage(error) ?? fallback;
}
