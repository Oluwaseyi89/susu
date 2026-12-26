import type { SignedIn } from '@/lib/domain/session';
import type { AuthService } from '@/services/auth/auth-service';
import { ApiError } from '@/lib/api/errors';
import { rawMessage, walletErrorMessage, walletErrorReason } from '@/services/wallet/wallet-errors';
import type { WalletSigner } from '@/services/wallet/wallet-signer';

export interface SignInDeps {
  auth: AuthService;
  signer: WalletSigner;
  /** Told when the wallet is asked to sign, and when the backend is checking the signature. */
  onStep?: (step: 'signing' | 'verifying') => void;
}

/**
 * Wallet sign-in, start to finish:
 * 1. ask the backend for a challenge transaction for `address`,
 * 2. have the wallet sign it for the network the challenge names,
 * 3. send it back, and the backend sets the httpOnly session cookie.
 *
 * The challenge is never submitted to the network; signing it only proves
 * the wallet holds the key for `address`.
 */
export async function signInWithWallet(
  address: string,
  { auth, signer, onStep }: SignInDeps,
): Promise<SignedIn> {
  const challenge = await auth.challenge(address);
  onStep?.('signing');
  const signed = await signer.signTransaction(challenge.transaction, {
    address,
    networkPassphrase: challenge.networkPassphrase,
  });
  onStep?.('verifying');
  return auth.verify(signed);
}

/** A readable message from whatever the wallet kit or the API threw. */
export function signInErrorMessage(error: unknown): string {
  // Wallet failures (declined, timed out, session ended) get a wallet message;
  // the backend's errors keep their own.
  if (error instanceof ApiError) return error.message || 'Sign-in failed. Please try again.';
  if (walletErrorReason(error) !== 'unknown') return walletErrorMessage(error);
  return rawMessage(error) ?? 'Sign-in failed. Please try again.';
}
