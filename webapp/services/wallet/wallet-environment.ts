/**
 * Facts about the browser and the build that decide how a wallet connects.
 * Pure functions with no wallet kit import, so any component can call them
 * while rendering.
 *
 * Phones have no browser extensions, so Freighter (Varial) and LOBSTR can
 * only reach a phone browser through WalletConnect: the dapp shows a link
 * (or QR code on a desktop) and the wallet's mobile app approves the session.
 */

export type StellarNetworkName = 'testnet' | 'public' | 'futurenet';

/** WalletConnect chain ids for Stellar (CAIP-2). */
export type WalletConnectChain = 'stellar:testnet' | 'stellar:pubnet';

/** The WalletConnect (Reown) project ID, or null when WalletConnect is off. */
export function getWalletConnectProjectId(
  env: Record<string, string | undefined> = {
    NEXT_PUBLIC_WALLET_CONNECT_PROJECT_ID: process.env.NEXT_PUBLIC_WALLET_CONNECT_PROJECT_ID,
  },
): string | null {
  const id = env.NEXT_PUBLIC_WALLET_CONNECT_PROJECT_ID?.trim();
  return id ? id : null;
}

/**
 * The WalletConnect chain for a network. Futurenet has no WalletConnect
 * chain id, so WalletConnect is off there.
 */
export function walletConnectChain(network: StellarNetworkName): WalletConnectChain | null {
  if (network === 'public') return 'stellar:pubnet';
  if (network === 'testnet') return 'stellar:testnet';
  return null;
}

/** True when this build can offer WalletConnect on `network`. */
export function isWalletConnectEnabled(
  network: StellarNetworkName,
  projectId: string | null = getWalletConnectProjectId(),
): boolean {
  return projectId !== null && walletConnectChain(network) !== null;
}

interface NavigatorLike {
  userAgent?: string;
  maxTouchPoints?: number;
  userAgentData?: { mobile?: boolean };
}

/**
 * True on phones and tablets, where wallet extensions don't exist. iPadOS
 * reports a desktop Mac user agent, so a touch-capable "Macintosh" counts
 * as a tablet too.
 */
export function isMobileBrowser(
  nav: NavigatorLike | undefined = typeof navigator === 'undefined'
    ? undefined
    : (navigator as NavigatorLike),
): boolean {
  if (!nav) return false;
  if (nav.userAgentData?.mobile) return true;
  const ua = nav.userAgent ?? '';
  if (/Android|iPhone|iPad|iPod|Mobile|Opera Mini|IEMobile/i.test(ua)) return true;
  return /Macintosh/i.test(ua) && (nav.maxTouchPoints ?? 0) > 1;
}
