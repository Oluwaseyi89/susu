/**
 * Connects the browser to a Stellar wallet (Freighter, LOBSTR, and others)
 * through @creit.tech/stellar-wallets-kit. The kit renders its own picker
 * modal, so this module initializes it once, opens that modal, and exposes
 * the connected address. Client-only: every export here touches `window`,
 * so call these only from 'use client' code, never during SSR.
 *
 * Desktop browsers talk to the Freighter (the kit's `VarialModule`, since
 * Freighter was renamed Varial) and LOBSTR extensions directly. Phones have
 * no extensions, so there the only way in is WalletConnect: the picker shows
 * WalletConnect, which opens the Varial or LOBSTR app to approve the
 * connection and, later, every signature. WalletConnect is on when
 * NEXT_PUBLIC_WALLET_CONNECT_PROJECT_ID is set; inside the Varial mobile
 * app's own browser the kit picks it without showing the picker.
 */
import {
  WALLET_MESSAGES,
  WalletError,
  walletErrorMessage,
  walletErrorReason,
} from './wallet-errors';
import {
  getWalletConnectProjectId,
  isMobileBrowser,
  walletConnectChain,
  type StellarNetworkName,
} from './wallet-environment';

export type { StellarNetworkName } from './wallet-environment';

export interface WalletAccount {
  address: string;
}

/** Which kind of wallet is connected: a browser extension or a phone app over WalletConnect. */
export type WalletKind = 'extension' | 'walletconnect';

/** The wallet app a WalletConnect session is with, and a link that opens it (when it gave one). */
export interface WalletAppLink {
  name: string;
  href: string | null;
}

/** How long to wait for a phone wallet to approve a signature before giving up. */
export const WALLETCONNECT_SIGN_TIMEOUT_MS = 3 * 60 * 1000;
/** How long to wait for the WalletConnect client to start before opening the picker. */
export const WALLETCONNECT_READY_TIMEOUT_MS = 6000;

const WALLET_CONNECT_ID = 'wallet_connect';
const VARIAL_ID = 'varial';

/**
 * WalletConnect registry ids of the wallets that can sign Stellar
 * transactions (the same ids the kit features). The WalletConnect modal
 * lists only these, so a phone user isn't offered an EVM-only wallet.
 */
export const STELLAR_WALLETCONNECT_WALLETS = {
  varial: '997a355c8f682468706a76cff1b004a7115f505fb962dac54b6e9b442dd1c380',
  lobstr: '76a3d548a08cf402f5c7d021f24fd2881d767084b387a5325df88bc3d4b6f21b',
} as const;

/** Which Stellar network the wallet should sign for. Defaults to testnet. */
export function getStellarNetworkName(): StellarNetworkName {
  const raw = process.env.NEXT_PUBLIC_STELLAR_NETWORK?.trim().toLowerCase();
  return raw === 'public' || raw === 'futurenet' ? raw : 'testnet';
}

/** The slice of the kit's WalletConnect module this file uses. */
interface WalletConnectModuleLike {
  isAvailable(): Promise<boolean>;
  getSessions(): Promise<WalletConnectSession[]>;
}

interface WalletConnectSession {
  topic: string;
  namespaces?: { stellar?: { accounts?: string[] } };
  peer?: { metadata?: { name?: string; redirect?: { native?: string; universal?: string } } };
}

type Kit = typeof import('@creit.tech/stellar-wallets-kit');

let kitReady: Promise<Kit> | null = null;
let walletConnect: WalletConnectModuleLike | null = null;

function currentTheme(): 'dark' | 'light' {
  return document.documentElement.classList.contains('dark') ? 'dark' : 'light';
}

async function loadKit(): Promise<Kit> {
  if (typeof window === 'undefined') {
    throw new Error('The wallet kit is client-only; it cannot run during server rendering.');
  }
  if (!kitReady) {
    kitReady = (async () => {
      const [kit, { VarialModule }, { LobstrModule }] = await Promise.all([
        import('@creit.tech/stellar-wallets-kit'),
        import('@creit.tech/stellar-wallets-kit/modules/varial'),
        import('@creit.tech/stellar-wallets-kit/modules/lobstr'),
      ]);
      const network = getStellarNetworkName();
      const projectId = getWalletConnectProjectId();
      const chain = walletConnectChain(network);
      const walletConnectOn = projectId !== null && chain !== null;
      // Phones can't run extensions, so with WalletConnect on, a phone gets
      // only WalletConnect rather than a list of "Install" links. (The kit's
      // own `hideUnsupportedWallets` option is stored but never applied in 2.8.)
      const modules: unknown[] =
        isMobileBrowser() && walletConnectOn ? [] : [new VarialModule(), new LobstrModule()];

      if (projectId && chain) {
        const { WalletConnectModule } =
          await import('@creit.tech/stellar-wallets-kit/modules/wallet-connect');
        const module = new WalletConnectModule({
          projectId,
          metadata: {
            name: 'Susu',
            description: 'A trustless rotating savings circle on Stellar.',
            url: window.location.origin,
            icons: [`${window.location.origin}/icon.svg`],
          },
          // The kit defaults to mainnet only; a testnet session must ask for
          // testnet, or the wallet refuses every testnet signature.
          allowedChains: [chain as never],
          // Only Stellar wallets, no email/social login: this modal exists
          // just to hand the connection to Varial or LOBSTR.
          appKitOptions: {
            featuredWalletIds: Object.values(STELLAR_WALLETCONNECT_WALLETS),
            includeWalletIds: Object.values(STELLAR_WALLETCONNECT_WALLETS),
            allWallets: 'HIDE',
            themeMode: currentTheme(),
            features: {
              analytics: false,
              email: false,
              socials: false,
              swaps: false,
              onramp: false,
              history: false,
            },
          } as never,
        });
        walletConnect = module as unknown as WalletConnectModuleLike;
        modules.push(module);
      }

      kit.StellarWalletsKit.init({
        modules: modules as never,
        network:
          network === 'public'
            ? kit.Networks.PUBLIC
            : network === 'futurenet'
              ? kit.Networks.FUTURENET
              : kit.Networks.TESTNET,
      });
      return kit;
    })();
    // Let a failed load be retried.
    kitReady.catch(() => {
      kitReady = null;
    });
  }
  return kitReady;
}

/** Forgets the loaded kit. Tests only. */
export function resetWalletKitForTests(): void {
  kitReady = null;
  walletConnect = null;
}

/**
 * Waits for the WalletConnect client to start (it connects to the relay in
 * the background). The picker marks WalletConnect unavailable until then.
 */
async function waitForWalletConnect(timeoutMs = WALLETCONNECT_READY_TIMEOUT_MS): Promise<boolean> {
  if (!walletConnect) return false;
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    if (await walletConnect.isAvailable().catch(() => false)) return true;
    if (Date.now() >= deadline) return false;
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
}

function selectedModuleOf(kit: Kit): { productId: string } | null {
  try {
    return kit.StellarWalletsKit.selectedModule as { productId: string };
  } catch {
    return null; // No wallet selected yet.
  }
}

/** Opens the wallet picker modal; resolves once the user connects one. */
export async function connectWallet(): Promise<WalletAccount> {
  const { StellarWalletsKit } = await loadKit();
  const phone = isMobileBrowser();
  if (phone && !walletConnect) {
    throw new WalletError(WALLET_MESSAGES['no-wallet-on-phone'], 'no-wallet-on-phone');
  }
  if (walletConnect && !(await waitForWalletConnect()) && phone) {
    // On a phone WalletConnect is the only option, so don't show an empty picker.
    throw new WalletError(WALLET_MESSAGES['not-ready'], 'not-ready');
  }
  const { address } = await StellarWalletsKit.authModal();
  return { address };
}

export async function disconnectWallet(): Promise<void> {
  const { StellarWalletsKit } = await loadKit();
  await StellarWalletsKit.disconnect();
}

/** The address already connected this session, if any. */
export async function getConnectedAddress(): Promise<string | null> {
  const { StellarWalletsKit } = await loadKit();
  try {
    const { address } = await StellarWalletsKit.getAddress();
    return address;
  } catch {
    return null;
  }
}

/** Fires whenever the connected address changes (connect, disconnect, or wallet switch). */
export async function onWalletAddressChange(
  callback: (address: string | null) => void,
): Promise<() => void> {
  const { StellarWalletsKit, KitEventType } = await loadKit();
  return StellarWalletsKit.on(KitEventType.STATE_UPDATED, (event) => {
    callback(event.payload.address ?? null);
  });
}

/** Whether the connected wallet is an extension or a phone app, or null when none is. */
export async function getConnectedWalletKind(): Promise<WalletKind | null> {
  const module = selectedModuleOf(await loadKit());
  if (!module) return null;
  return module.productId === WALLET_CONNECT_ID ? 'walletconnect' : 'extension';
}

async function sessionFor(address: string): Promise<WalletConnectSession | null> {
  if (!walletConnect) return null;
  const sessions = await walletConnect.getSessions().catch(() => []);
  return (
    sessions.find((session) =>
      (session.namespaces?.stellar?.accounts ?? []).some(
        (account) => account.split(':')[2] === address,
      ),
    ) ?? null
  );
}

/**
 * Checks, before asking for a signature, which account the wallet will
 * actually sign with. Resolves to that account (which may differ from
 * `remembered` if the user switched accounts in the extension), or null when
 * the wallet has to be connected again (no wallet selected, the WalletConnect
 * session ended, or the extension couldn't say). For an extension this may
 * show the wallet's "connect this site" prompt, which is what a site that
 * isn't connected for the current account needs anyway.
 */
export async function confirmWalletAddress(remembered: string): Promise<string | null> {
  const kit = await loadKit();
  const module = selectedModuleOf(kit);
  if (!module) return null;

  if (module.productId === WALLET_CONNECT_ID) {
    if (!(await waitForWalletConnect())) return null;
    if (await sessionFor(remembered)) return remembered;
    await kit.StellarWalletsKit.disconnect().catch(() => {});
    return null;
  }

  try {
    const { address } = await kit.StellarWalletsKit.fetchAddress();
    return address || null;
  } catch (error) {
    if (walletErrorReason(error) === 'rejected') {
      throw new WalletError(walletErrorMessage(error), 'rejected');
    }
    return null;
  }
}

/** The phone wallet app the WalletConnect session is with, so the UI can offer to open it. */
export async function getWalletAppLink(address: string): Promise<WalletAppLink | null> {
  const kit = await loadKit();
  if (selectedModuleOf(kit)?.productId !== WALLET_CONNECT_ID) return null;
  const metadata = (await sessionFor(address))?.peer?.metadata;
  if (!metadata) return null;
  return {
    name: metadata.name || 'your wallet app',
    href: metadata.redirect?.native || metadata.redirect?.universal || null,
  };
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new WalletError(WALLET_MESSAGES.timeout, 'timeout')), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

function short(address: string): string {
  return `${address.slice(0, 4)}...${address.slice(-4)}`;
}

/**
 * Signs a base64 transaction envelope with the connected wallet: an
 * extension's popup, or the phone app over WalletConnect. Failures reject
 * with a WalletError whose message is fit to show.
 */
export async function signWithWallet(
  xdr: string,
  { address, networkPassphrase }: { address: string; networkPassphrase: string },
  { timeoutMs = WALLETCONNECT_SIGN_TIMEOUT_MS }: { timeoutMs?: number } = {},
): Promise<string> {
  const kit = await loadKit();
  const module = selectedModuleOf(kit);
  if (!module) {
    throw new WalletError('No wallet is connected. Connect your wallet first.', 'session-ended');
  }
  const viaWalletConnect = module.productId === WALLET_CONNECT_ID;
  if (viaWalletConnect && !(await waitForWalletConnect())) {
    throw new WalletError(WALLET_MESSAGES['not-ready'], 'not-ready');
  }

  if (module.productId === VARIAL_ID) {
    // Freighter signs with whichever account is active in it. If that isn't
    // the account this transaction is for, it can't be approved, so say so
    // (and move the page to that account) instead of showing a dead prompt.
    const active = await (
      module as unknown as {
        getAddress(params: { skipRequestAccess: boolean }): Promise<{ address: string }>;
      }
    )
      .getAddress({ skipRequestAccess: true })
      .then(({ address: current }) => current)
      .catch(() => null);
    if (active && active !== address) {
      await kit.StellarWalletsKit.fetchAddress().catch(() => {});
      throw new WalletError(
        `Your wallet is on a different account (${short(active)}). The page has switched to it; try again.`,
        'account-changed',
      );
    }
  }

  try {
    const signing = kit.StellarWalletsKit.signTransaction(xdr, { address, networkPassphrase });
    const { signedTxXdr } = viaWalletConnect
      ? await withTimeout(signing, timeoutMs)
      : await signing;
    return signedTxXdr;
  } catch (error) {
    if (error instanceof WalletError) throw error;
    const reason = walletErrorReason(error);
    if (viaWalletConnect && reason === 'session-ended') {
      await kit.StellarWalletsKit.disconnect().catch(() => {});
    }
    throw new WalletError(walletErrorMessage(error), reason);
  }
}
