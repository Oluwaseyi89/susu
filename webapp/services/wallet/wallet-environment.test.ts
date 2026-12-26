import { describe, expect, it } from 'vitest';
import {
  getWalletConnectProjectId,
  isMobileBrowser,
  isWalletConnectEnabled,
  walletConnectChain,
} from '@/services/wallet/wallet-environment';

const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const ANDROID =
  'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36';
const MAC =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15';
const WINDOWS =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

describe('getWalletConnectProjectId', () => {
  it('reads the project ID, treating blank as unset', () => {
    expect(getWalletConnectProjectId({ NEXT_PUBLIC_WALLET_CONNECT_PROJECT_ID: ' abc123 ' })).toBe(
      'abc123',
    );
    expect(getWalletConnectProjectId({ NEXT_PUBLIC_WALLET_CONNECT_PROJECT_ID: '  ' })).toBeNull();
    expect(getWalletConnectProjectId({})).toBeNull();
  });
});

describe('walletConnectChain', () => {
  it('maps testnet and mainnet to their WalletConnect chains; futurenet has none', () => {
    expect(walletConnectChain('testnet')).toBe('stellar:testnet');
    expect(walletConnectChain('public')).toBe('stellar:pubnet');
    expect(walletConnectChain('futurenet')).toBeNull();
  });

  it('is enabled only with a project ID on a WalletConnect network', () => {
    expect(isWalletConnectEnabled('testnet', 'abc')).toBe(true);
    expect(isWalletConnectEnabled('testnet', null)).toBe(false);
    expect(isWalletConnectEnabled('futurenet', 'abc')).toBe(false);
  });
});

describe('isMobileBrowser', () => {
  it('detects phones and tablets, including iPads that report a Mac', () => {
    expect(isMobileBrowser({ userAgent: IPHONE })).toBe(true);
    expect(isMobileBrowser({ userAgent: ANDROID })).toBe(true);
    expect(isMobileBrowser({ userAgent: MAC, maxTouchPoints: 5 })).toBe(true);
    expect(isMobileBrowser({ userAgent: WINDOWS, userAgentData: { mobile: true } })).toBe(true);
  });

  it('treats desktops as desktops', () => {
    expect(isMobileBrowser({ userAgent: MAC, maxTouchPoints: 0 })).toBe(false);
    expect(isMobileBrowser({ userAgent: WINDOWS })).toBe(false);
    expect(isMobileBrowser(undefined)).toBe(false);
  });
});
