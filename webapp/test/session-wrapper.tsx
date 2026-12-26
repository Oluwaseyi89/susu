import type { ReactNode } from 'react';
import { SessionProvider, type SignInWallet } from '@/components/providers/session-provider';
import { WalletProvider } from '@/components/providers/wallet-provider';
import type { AuthService } from '@/services/auth/auth-service';
import type { WalletSigner } from '@/services/wallet/wallet-signer';
import { fakeSignInWallet } from '@/test/fixtures/session';

/**
 * Wallet and session providers around `children`, with a fake backend and
 * wallet signer. Mock '@/services/wallet/wallet-service' in the test file to
 * control what the wallet picker returns.
 */
export function sessionWrapper({
  auth,
  signer,
  wallet = fakeSignInWallet(),
}: {
  auth: AuthService;
  signer: WalletSigner;
  /** Sign-in's wallet checks; by default the remembered account is still current. */
  wallet?: SignInWallet;
}) {
  return function SessionWrapper({ children }: { children: ReactNode }) {
    return (
      <WalletProvider>
        <SessionProvider auth={auth} signer={signer} wallet={wallet}>
          {children}
        </SessionProvider>
      </WalletProvider>
    );
  };
}
