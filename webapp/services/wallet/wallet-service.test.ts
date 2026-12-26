import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WALLET_MESSAGES, WalletError } from '@/services/wallet/wallet-errors';

/**
 * The wallet kit and its modules, faked: the real ones talk to browser
 * extensions and the WalletConnect relay.
 */
const fake = vi.hoisted(() => {
  const state = {
    selected: null as null | {
      productId: string;
      getAddress?: (params?: unknown) => Promise<{ address: string }>;
    },
    walletConnectParams: null as null | Record<string, unknown>,
    walletConnectReady: true,
    sessions: [] as unknown[],
  };
  const kit = {
    init: vi.fn(),
    authModal: vi.fn(),
    getAddress: vi.fn(),
    fetchAddress: vi.fn(),
    signTransaction: vi.fn(),
    disconnect: vi.fn(async () => {}),
    on: vi.fn(),
    get selectedModule() {
      if (!state.selected) throw { code: -3, message: 'Please set the wallet first' };
      return state.selected;
    },
  };
  class WalletConnectModule {
    constructor(params: Record<string, unknown>) {
      state.walletConnectParams = params;
    }
    async isAvailable() {
      return state.walletConnectReady;
    }
    async getSessions() {
      return state.sessions;
    }
  }
  return { state, kit, WalletConnectModule };
});

vi.mock('@creit.tech/stellar-wallets-kit', () => ({
  StellarWalletsKit: fake.kit,
  Networks: {
    PUBLIC: 'Public Global Stellar Network ; September 2015',
    TESTNET: 'Test SDF Network ; September 2015',
    FUTURENET: 'Test SDF Future Network ; October 2022',
  },
  KitEventType: { STATE_UPDATED: 'STATE_UPDATE' },
}));
vi.mock('@creit.tech/stellar-wallets-kit/modules/varial', () => ({
  VarialModule: class {
    productId = 'varial';
  },
}));
vi.mock('@creit.tech/stellar-wallets-kit/modules/lobstr', () => ({
  LobstrModule: class {
    productId = 'lobstr';
  },
}));
vi.mock('@creit.tech/stellar-wallets-kit/modules/wallet-connect', () => ({
  WalletConnectModule: fake.WalletConnectModule,
}));

const ACCOUNT = 'GDMVDJJ5DS6LR4AV3ZLFWDIGGFRIJIRWY6JJXPYEO2F2SW4CD5XIIQED';
const OTHER = 'GA5TBSBGERHVMEFBJGEM3KYMRLWO73Y2QRAV6P66GPEBOJ5ZMJUT7LLY';
const TESTNET = 'Test SDF Network ; September 2015';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) Mobile/15E148';

async function load() {
  const service = await import('@/services/wallet/wallet-service');
  service.resetWalletKitForTests();
  return service;
}

function onPhone() {
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(IPHONE);
}

beforeEach(() => {
  fake.state.selected = null;
  fake.state.walletConnectParams = null;
  fake.state.walletConnectReady = true;
  fake.state.sessions = [];
  vi.stubEnv('NEXT_PUBLIC_STELLAR_NETWORK', 'testnet');
  vi.stubEnv('NEXT_PUBLIC_WALLET_CONNECT_PROJECT_ID', 'test-project');
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe('registering WalletConnect', () => {
  it('asks for a testnet session on testnet (the kit defaults to mainnet only)', async () => {
    const { connectWallet } = await load();
    fake.kit.authModal.mockResolvedValue({ address: ACCOUNT });

    await connectWallet();

    expect(fake.state.walletConnectParams).toMatchObject({
      projectId: 'test-project',
      allowedChains: ['stellar:testnet'],
      metadata: { name: 'Susu', url: window.location.origin },
    });
    const modules = fake.kit.init.mock.calls[0][0].modules as Array<{ productId?: string }>;
    expect(modules).toHaveLength(3);
  });

  it('asks for a mainnet session on the public network', async () => {
    vi.stubEnv('NEXT_PUBLIC_STELLAR_NETWORK', 'public');
    const { connectWallet } = await load();
    fake.kit.authModal.mockResolvedValue({ address: ACCOUNT });

    await connectWallet();

    expect(fake.state.walletConnectParams).toMatchObject({ allowedChains: ['stellar:pubnet'] });
  });

  it('lists only Stellar wallets (Varial and LOBSTR) in the WalletConnect modal', async () => {
    const { connectWallet, STELLAR_WALLETCONNECT_WALLETS } = await load();
    fake.kit.authModal.mockResolvedValue({ address: ACCOUNT });

    await connectWallet();

    const options = fake.state.walletConnectParams?.appKitOptions as Record<string, unknown>;
    expect(options.includeWalletIds).toEqual([
      STELLAR_WALLETCONNECT_WALLETS.varial,
      STELLAR_WALLETCONNECT_WALLETS.lobstr,
    ]);
    expect(options.allWallets).toBe('HIDE');
  });

  it('leaves WalletConnect out without a project ID', async () => {
    vi.stubEnv('NEXT_PUBLIC_WALLET_CONNECT_PROJECT_ID', '');
    const { connectWallet } = await load();
    fake.kit.authModal.mockResolvedValue({ address: ACCOUNT });

    await connectWallet();

    expect(fake.state.walletConnectParams).toBeNull();
    expect(fake.kit.init.mock.calls[0][0].modules).toHaveLength(2);
  });

  it('offers only WalletConnect on phones, and the extensions too on desktops', async () => {
    const desktop = await load();
    fake.kit.authModal.mockResolvedValue({ address: ACCOUNT });
    await desktop.connectWallet();
    const desktopModules = fake.kit.init.mock.calls[0][0].modules as unknown[];
    expect(desktopModules).toHaveLength(3);
    expect(desktopModules[2]).toBeInstanceOf(fake.WalletConnectModule);

    onPhone();
    const phone = await load();
    await phone.connectWallet();
    const phoneModules = fake.kit.init.mock.calls[1][0].modules as unknown[];
    expect(phoneModules).toHaveLength(1);
    expect(phoneModules[0]).toBeInstanceOf(fake.WalletConnectModule);
  });
});

describe('connectWallet', () => {
  it('explains, on a phone without WalletConnect, why no wallet can connect', async () => {
    onPhone();
    vi.stubEnv('NEXT_PUBLIC_WALLET_CONNECT_PROJECT_ID', '');
    const { connectWallet } = await load();

    await expect(connectWallet()).rejects.toThrow(WALLET_MESSAGES['no-wallet-on-phone']);
    expect(fake.kit.authModal).not.toHaveBeenCalled();
  });

  it('waits for WalletConnect to start before opening the picker', async () => {
    fake.state.walletConnectReady = false;
    const { connectWallet } = await load();
    fake.kit.authModal.mockResolvedValue({ address: ACCOUNT });
    setTimeout(() => (fake.state.walletConnectReady = true), 300);

    await expect(connectWallet()).resolves.toEqual({ address: ACCOUNT });
  });
});

describe('confirmWalletAddress', () => {
  it('asks an extension which account is active (it may have switched)', async () => {
    const { confirmWalletAddress } = await load();
    fake.state.selected = { productId: 'varial' };
    fake.kit.fetchAddress.mockResolvedValue({ address: OTHER });

    await expect(confirmWalletAddress(ACCOUNT)).resolves.toBe(OTHER);
  });

  it('reports a declined "connect this site" prompt as declined', async () => {
    const { confirmWalletAddress } = await load();
    fake.state.selected = { productId: 'varial' };
    fake.kit.fetchAddress.mockRejectedValue({ code: -4, message: 'User declined access' });

    await expect(confirmWalletAddress(ACCOUNT)).rejects.toThrow(WALLET_MESSAGES.rejected);
  });

  it('keeps a WalletConnect account whose session is still open', async () => {
    const { confirmWalletAddress, connectWallet } = await load();
    fake.kit.authModal.mockResolvedValue({ address: ACCOUNT });
    await connectWallet();
    fake.state.selected = { productId: 'wallet_connect' };
    fake.state.sessions = [
      { topic: 't1', namespaces: { stellar: { accounts: [`stellar:testnet:${ACCOUNT}`] } } },
    ];

    await expect(confirmWalletAddress(ACCOUNT)).resolves.toBe(ACCOUNT);
    expect(fake.kit.disconnect).not.toHaveBeenCalled();
  });

  it('drops an ended WalletConnect session so the user reconnects', async () => {
    const { confirmWalletAddress, connectWallet } = await load();
    fake.kit.authModal.mockResolvedValue({ address: ACCOUNT });
    await connectWallet();
    fake.state.selected = { productId: 'wallet_connect' };
    fake.state.sessions = [];

    await expect(confirmWalletAddress(ACCOUNT)).resolves.toBeNull();
    expect(fake.kit.disconnect).toHaveBeenCalled();
  });

  it('needs a new connection when no wallet is selected', async () => {
    const { confirmWalletAddress } = await load();
    await expect(confirmWalletAddress(ACCOUNT)).resolves.toBeNull();
  });
});

describe('getWalletAppLink', () => {
  it("names the phone app and links to it from the session's metadata", async () => {
    const { getWalletAppLink, connectWallet } = await load();
    fake.kit.authModal.mockResolvedValue({ address: ACCOUNT });
    await connectWallet();
    fake.state.selected = { productId: 'wallet_connect' };
    fake.state.sessions = [
      {
        topic: 't1',
        namespaces: { stellar: { accounts: [`stellar:testnet:${ACCOUNT}`] } },
        peer: { metadata: { name: 'LOBSTR', redirect: { native: 'lobstr://' } } },
      },
    ];

    await expect(getWalletAppLink(ACCOUNT)).resolves.toEqual({
      name: 'LOBSTR',
      href: 'lobstr://',
    });
  });

  it('has no app to open for an extension', async () => {
    const { getWalletAppLink } = await load();
    fake.state.selected = { productId: 'varial' };
    await expect(getWalletAppLink(ACCOUNT)).resolves.toBeNull();
  });
});

describe('signWithWallet', () => {
  it('signs with the connected wallet for the given network', async () => {
    const { signWithWallet } = await load();
    fake.state.selected = { productId: 'lobstr' };
    fake.kit.signTransaction.mockResolvedValue({ signedTxXdr: 'signed-xdr' });

    await expect(
      signWithWallet('xdr', { address: ACCOUNT, networkPassphrase: TESTNET }),
    ).resolves.toBe('signed-xdr');
    expect(fake.kit.signTransaction).toHaveBeenCalledWith('xdr', {
      address: ACCOUNT,
      networkPassphrase: TESTNET,
    });
  });

  it("stops before Freighter's prompt when it's on another account, and moves the page to it", async () => {
    const { signWithWallet } = await load();
    fake.state.selected = {
      productId: 'varial',
      getAddress: vi.fn(async () => ({ address: OTHER })),
    };

    const signing = signWithWallet('xdr', { address: ACCOUNT, networkPassphrase: TESTNET });

    await expect(signing).rejects.toBeInstanceOf(WalletError);
    await expect(signing).rejects.toThrow(/different account \(GA5T\.\.\.7LLY\)/);
    expect(fake.kit.signTransaction).not.toHaveBeenCalled();
    expect(fake.kit.fetchAddress).toHaveBeenCalled();
    expect(fake.state.selected.getAddress).toHaveBeenCalledWith({ skipRequestAccess: true });
  });

  it('turns a declined signature into a readable WalletError', async () => {
    const { signWithWallet } = await load();
    fake.state.selected = { productId: 'lobstr' };
    fake.kit.signTransaction.mockRejectedValue({ code: 5000, message: 'User rejected.' });

    await expect(
      signWithWallet('xdr', { address: ACCOUNT, networkPassphrase: TESTNET }),
    ).rejects.toMatchObject({ message: WALLET_MESSAGES.rejected, reason: 'rejected' });
  });

  it('gives up on a phone wallet that never answers', async () => {
    const { signWithWallet, connectWallet } = await load();
    fake.kit.authModal.mockResolvedValue({ address: ACCOUNT });
    await connectWallet();
    fake.state.selected = { productId: 'wallet_connect' };
    fake.kit.signTransaction.mockReturnValue(new Promise(() => {}));

    await expect(
      signWithWallet('xdr', { address: ACCOUNT, networkPassphrase: TESTNET }, { timeoutMs: 50 }),
    ).rejects.toMatchObject({ message: WALLET_MESSAGES.timeout, reason: 'timeout' });
  });

  it('drops an ended WalletConnect session when signing finds it gone', async () => {
    const { signWithWallet, connectWallet } = await load();
    fake.kit.authModal.mockResolvedValue({ address: ACCOUNT });
    await connectWallet();
    fake.state.selected = { productId: 'wallet_connect' };
    fake.kit.signTransaction.mockRejectedValue(
      new Error('No WalletConnect session found or it expired for the selected address.'),
    );

    await expect(
      signWithWallet('xdr', { address: ACCOUNT, networkPassphrase: TESTNET }),
    ).rejects.toMatchObject({ reason: 'session-ended' });
    expect(fake.kit.disconnect).toHaveBeenCalled();
  });

  it('asks to connect first when no wallet is selected', async () => {
    const { signWithWallet } = await load();
    await expect(
      signWithWallet('xdr', { address: ACCOUNT, networkPassphrase: TESTNET }),
    ).rejects.toThrow('No wallet is connected. Connect your wallet first.');
  });
});
