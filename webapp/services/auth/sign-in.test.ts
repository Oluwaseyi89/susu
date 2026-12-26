import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api/errors';
import type { AuthChallenge, SignedIn } from '@/lib/domain/session';
import type { AuthService } from '@/services/auth/auth-service';
import { signInErrorMessage, signInWithWallet } from '@/services/auth/sign-in';
import type { WalletSigner } from '@/services/wallet/wallet-signer';
import { fakeAuthService, fakeSigner, signedIn, WALLET } from '@/test/fixtures/session';

describe('signInWithWallet', () => {
  it('signs the challenge for the network it names and sends it back', async () => {
    const auth = fakeAuthService();
    const signer = fakeSigner();

    await expect(signInWithWallet(WALLET, { auth, signer })).resolves.toEqual(signedIn());

    expect(auth.challenge).toHaveBeenCalledWith(WALLET);
    expect(signer.signTransaction).toHaveBeenCalledWith('challenge-xdr', {
      address: WALLET,
      networkPassphrase: 'Test SDF Network ; September 2015',
    });
    expect(auth.verify).toHaveBeenCalledWith('signed:challenge-xdr');
  });

  it('stops before verifying when the wallet refuses to sign', async () => {
    const auth = fakeAuthService();
    const signer: WalletSigner = {
      signTransaction: vi.fn().mockRejectedValue({ code: -1, message: 'User declined' }),
    };

    await expect(signInWithWallet(WALLET, { auth, signer })).rejects.toEqual({
      code: -1,
      message: 'User declined',
    });
    expect(auth.verify).not.toHaveBeenCalled();
  });

  it('does not ask the wallet to sign when the challenge request fails', async () => {
    const auth: AuthService = {
      ...fakeAuthService(),
      challenge: vi.fn<(address: string) => Promise<AuthChallenge>>(() =>
        Promise.reject(new ApiError('Too many requests.', 429)),
      ),
    };
    const signer = fakeSigner();

    await expect(signInWithWallet(WALLET, { auth, signer })).rejects.toThrow('Too many requests.');
    expect(signer.signTransaction).not.toHaveBeenCalled();
  });

  it('passes on a rejected signature from the backend', async () => {
    const auth: AuthService = {
      ...fakeAuthService(),
      verify: vi.fn<(xdr: string) => Promise<SignedIn>>(() =>
        Promise.reject(new ApiError('Invalid challenge: bad signature', 401)),
      ),
    };

    await expect(signInWithWallet(WALLET, { auth, signer: fakeSigner() })).rejects.toThrow(
      'Invalid challenge: bad signature',
    );
  });
});

describe('signInErrorMessage', () => {
  it('reads Errors and kit rejections, and falls back otherwise', () => {
    expect(signInErrorMessage(new Error('Nope'))).toBe('Nope');
    expect(signInErrorMessage({ code: -3, message: 'Something odd' })).toBe('Something odd');
    expect(signInErrorMessage(undefined)).toBe('Sign-in failed. Please try again.');
  });

  it('explains wallet failures: declined, timed out, ended connection', () => {
    expect(signInErrorMessage({ code: -3, message: 'User declined' })).toBe(
      'You declined the request in your wallet.',
    );
    expect(signInErrorMessage({ code: 5000, message: 'User rejected.' })).toBe(
      'You declined the request in your wallet.',
    );
    expect(
      signInErrorMessage(
        new Error('No WalletConnect session found or it expired for the selected address.'),
      ),
    ).toBe('Your wallet connection has ended. Connect your wallet again.');
  });

  it("keeps the backend's own message, even when it mentions expiry", () => {
    expect(signInErrorMessage(new ApiError('Invalid challenge: expired', 401))).toBe(
      'Invalid challenge: expired',
    );
  });
});

describe('signInWithWallet steps', () => {
  it('reports when the wallet is asked to sign, then when the backend checks it', async () => {
    const steps: string[] = [];
    const auth = fakeAuthService();
    const signer = fakeSigner();
    signer.signTransaction.mockImplementation(async (xdr) => {
      steps.push('wallet signs');
      return `signed:${xdr}`;
    });
    auth.verify.mockImplementation(async () => {
      steps.push('backend verifies');
      return signedIn();
    });

    await signInWithWallet(WALLET, { auth, signer, onStep: (step) => steps.push(step) });

    expect(steps).toEqual(['signing', 'wallet signs', 'verifying', 'backend verifies']);
  });
});
