import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SignInPrompt } from '@/components/layout/sign-in-prompt';
import { useSession } from '@/components/providers/session-provider';
import { fakeAuthService, fakeSignInWallet, fakeSigner, WALLET } from '@/test/fixtures/session';
import { sessionWrapper } from '@/test/session-wrapper';

const navigation = vi.hoisted(() => ({
  search: '',
  replace: vi.fn(),
}));
vi.mock('next/navigation', () => ({
  usePathname: () => '/',
  useRouter: () => ({ replace: navigation.replace }),
  useSearchParams: () => new URLSearchParams(navigation.search),
}));

const walletService = vi.hoisted(() => ({
  connectWallet: vi.fn(),
  disconnectWallet: vi.fn(),
  getConnectedAddress: vi.fn(),
  onWalletAddressChange: vi.fn(),
}));
vi.mock('@/services/wallet/wallet-service', () => walletService);

beforeEach(() => {
  navigation.search = '';
  walletService.connectWallet.mockResolvedValue({ address: WALLET });
  walletService.disconnectWallet.mockResolvedValue(undefined);
  walletService.getConnectedAddress.mockResolvedValue(null);
  walletService.onWalletAddressChange.mockResolvedValue(() => {});
});

function renderPrompt() {
  const auth = fakeAuthService();
  render(<SignInPrompt />, { wrapper: sessionWrapper({ auth, signer: fakeSigner() }) });
  return { auth };
}

describe('SignInPrompt', () => {
  it('stays hidden unless the proxy asked for sign-in', async () => {
    const { auth } = renderPrompt();

    await waitFor(() => expect(auth.me).toHaveBeenCalled());
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('offers sign-in, then returns to the page that needed it', async () => {
    navigation.search = 'signin=1&next=%2Fprofile';
    renderPrompt();

    expect(await screen.findByText('Sign in with your wallet to open that page.')).toBeVisible();
    await userEvent.click(await screen.findByRole('button', { name: 'Sign in' }));

    await waitFor(() => expect(navigation.replace).toHaveBeenCalledWith('/profile'));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('never sends people off-site after signing in', async () => {
    navigation.search = 'signin=1&next=%2F%2Fevil.example';
    renderPrompt();

    await userEvent.click(await screen.findByRole('button', { name: 'Sign in' }));

    await waitFor(() => expect(navigation.replace).toHaveBeenCalledWith('/'));
  });

  it('shows why connecting or signing in failed on any page, and can be dismissed', async () => {
    const auth = fakeAuthService();
    const signer = fakeSigner();
    signer.signTransaction.mockRejectedValue({ code: 5000, message: 'User rejected.' });
    render(
      <>
        <SignInPrompt />
        <SignInButton />
      </>,
      { wrapper: sessionWrapper({ auth, signer }) },
    );

    await userEvent.click(await screen.findByRole('button', { name: 'Start sign-in' }));

    expect(await screen.findByText(/You declined the request in your wallet\./)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeEnabled();

    await userEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    await waitFor(() => expect(screen.queryByRole('status')).not.toBeInTheDocument());
  });

  it('shows a wallet connect failure too (e.g. a phone with no wallet connection set up)', async () => {
    walletService.connectWallet.mockRejectedValue(
      new Error("Phone browsers can't use wallet extensions."),
    );
    render(
      <>
        <SignInPrompt />
        <SignInButton />
      </>,
      { wrapper: sessionWrapper({ auth: fakeAuthService(), signer: fakeSigner() }) },
    );

    await userEvent.click(await screen.findByRole('button', { name: 'Start sign-in' }));

    expect(await screen.findByText(/Phone browsers can't use wallet extensions\./)).toBeVisible();
  });

  it('offers to open the phone wallet app while it waits for approval', async () => {
    const signer = fakeSigner();
    signer.signTransaction.mockImplementation(() => new Promise<string>(() => {}));
    const wallet = fakeSignInWallet({
      appLink: vi.fn(async () => ({ name: 'LOBSTR', href: 'lobstr://' })),
    });
    render(
      <>
        <SignInPrompt />
        <SignInButton />
      </>,
      { wrapper: sessionWrapper({ auth: fakeAuthService(), signer, wallet }) },
    );

    await userEvent.click(await screen.findByRole('button', { name: 'Start sign-in' }));

    expect(await screen.findByText('Open LOBSTR to approve the sign-in.')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Open LOBSTR' })).toHaveAttribute('href', 'lobstr://');
  });
});

/** Starts sign-in from outside the prompt, like the header button does. */
function SignInButton() {
  const session = useSession();
  return (
    <button type="button" onClick={() => void session.signIn()}>
      Start sign-in
    </button>
  );
}
