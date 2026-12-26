import { describe, expect, it } from 'vitest';
import {
  WALLET_MESSAGES,
  WalletError,
  walletErrorMessage,
  walletErrorReason,
} from '@/services/wallet/wallet-errors';

describe('walletErrorReason', () => {
  it('recognizes a request the user declined, in every shape wallets use', () => {
    expect(walletErrorReason({ code: 5000, message: 'User rejected.' })).toBe('rejected');
    expect(walletErrorReason({ code: 4001, message: 'x' })).toBe('rejected');
    expect(walletErrorReason({ code: -4, message: 'User declined access' })).toBe('rejected');
    expect(walletErrorReason(new Error('Request denied by user'))).toBe('rejected');
  });

  it('recognizes an ended WalletConnect session', () => {
    expect(
      walletErrorReason(
        new Error('No WalletConnect session found or it expired for the selected address.'),
      ),
    ).toBe('session-ended');
    expect(walletErrorReason(new Error("No matching key. session topic doesn't exist: abc"))).toBe(
      'session-ended',
    );
  });

  it('recognizes a client still starting, and a request that timed out', () => {
    expect(walletErrorReason(new Error('WalletConnect modules has not been started yet.'))).toBe(
      'not-ready',
    );
    expect(walletErrorReason(new Error('Request expired. Please try again.'))).toBe('timeout');
  });

  it('keeps the reason a WalletError was given', () => {
    expect(walletErrorReason(new WalletError('x', 'account-changed'))).toBe('account-changed');
  });

  it('does not guess for anything else', () => {
    expect(walletErrorReason(new Error('Insufficient balance'))).toBe('unknown');
    expect(walletErrorReason(undefined)).toBe('unknown');
  });
});

describe('walletErrorMessage', () => {
  it('explains known failures in plain words', () => {
    expect(walletErrorMessage({ code: 5000, message: 'User rejected.' })).toBe(
      WALLET_MESSAGES.rejected,
    );
    expect(walletErrorMessage(new Error('Request expired.'))).toBe(WALLET_MESSAGES.timeout);
  });

  it("passes through a WalletError's own message and other errors' messages", () => {
    expect(walletErrorMessage(new WalletError('Switched account', 'account-changed'))).toBe(
      'Switched account',
    );
    expect(walletErrorMessage({ message: 'Insufficient balance' })).toBe('Insufficient balance');
    expect(walletErrorMessage(null, 'Fallback')).toBe('Fallback');
  });
});
