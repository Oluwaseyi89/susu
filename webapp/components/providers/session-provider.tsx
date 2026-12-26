'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { useWallet } from '@/components/providers/wallet-provider';
import { getApiBaseUrl } from '@/lib/api/config';
import { createHttpClient } from '@/lib/api/http-client';
import type { SessionStatus, SignInStep } from '@/lib/domain/session';
import type { UserProfile } from '@/lib/domain/types';
import { ApiAuthService, type AuthService } from '@/services/auth/auth-service';
import { signInErrorMessage, signInWithWallet } from '@/services/auth/sign-in';
import {
  confirmWalletAddress,
  getWalletAppLink,
  type WalletAppLink,
} from '@/services/wallet/wallet-service';
import { kitWalletSigner, type WalletSigner } from '@/services/wallet/wallet-signer';

/** Wallet checks sign-in makes before asking for a signature. Injected for tests. */
export interface SignInWallet {
  /**
   * The account the connected wallet will really sign with (it may have
   * switched), or null when it must be connected again.
   */
  confirmAddress(remembered: string): Promise<string | null>;
  /** The phone wallet app to open for approval, when connected over WalletConnect. */
  appLink(address: string): Promise<WalletAppLink | null>;
}

const kitSignInWallet: SignInWallet = {
  confirmAddress: (remembered) => confirmWalletAddress(remembered),
  appLink: (address) => getWalletAppLink(address),
};

export interface SessionState {
  status: SessionStatus;
  /** The signed-in wallet, or null when signed out (or still loading). */
  walletAddress: string | null;
  profile: UserProfile | null;
  /** True while a sign-in is in progress (picker, signature, verification). */
  isSigningIn: boolean;
  /** Which part of the sign-in is in progress, or null when none is. */
  signInStep: SignInStep | null;
  /**
   * While a phone wallet (WalletConnect) is asked to sign: which app, and a
   * link that opens it. Null otherwise.
   */
  walletApp: WalletAppLink | null;
  /** Why the last sign-in or sign-out failed; cleared on the next try. */
  error: string | null;
  /**
   * Connects a wallet if none is connected, has it sign the backend's
   * challenge, and lets the backend set the session cookie. Resolves once
   * signed in, or once the user backs out (status stays 'signed-out').
   */
  signIn: () => Promise<void>;
  /** Clears the session cookie and disconnects the wallet. */
  signOut: () => Promise<void>;
  /** Re-reads who the session cookie belongs to. */
  refresh: () => Promise<void>;
  /** Forgets the last sign-in error. */
  clearError: () => void;
}

const SessionContext = createContext<SessionState | null>(null);

export interface SessionProviderProps {
  children: ReactNode;
  /** Injected for tests. Defaults to the backend API through /api. */
  auth?: AuthService;
  /** Injected for tests. Defaults to the connected wallet, via the wallet kit. */
  signer?: WalletSigner;
  /** Injected for tests. Defaults to the wallet kit. */
  wallet?: SignInWallet;
}

/**
 * Who is signed in. The session is the backend's httpOnly cookie, so this
 * only ever asks the backend (`GET /auth/me`); nothing is kept in storage.
 * Must sit inside <WalletProvider>.
 */
export function SessionProvider({
  children,
  auth,
  signer = kitWalletSigner,
  wallet: walletChecks = kitSignInWallet,
}: SessionProviderProps) {
  const wallet = useWallet();
  const authService = useMemo(
    () => auth ?? new ApiAuthService(createHttpClient({ baseUrl: getApiBaseUrl() })),
    [auth],
  );
  const [status, setStatus] = useState<SessionStatus>('loading');
  const [walletAddress, setWalletAddress] = useState<string | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [signInStep, setSignInStep] = useState<SignInStep | null>(null);
  const [walletApp, setWalletApp] = useState<WalletAppLink | null>(null);
  const isSigningIn = signInStep !== null;
  const [error, setError] = useState<string | null>(null);

  const apply = useCallback(
    (session: { walletAddress: string; profile: UserProfile | null } | null) => {
      setWalletAddress(session?.walletAddress ?? null);
      setProfile(session?.profile ?? null);
      setStatus(session ? 'signed-in' : 'signed-out');
    },
    [],
  );

  const refresh = useCallback(async () => {
    try {
      apply(await authService.me());
    } catch {
      // Backend unreachable: treat as signed out; signing in will retry.
      apply(null);
    }
  }, [apply, authService]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const { address: connectedAddress, connect, disconnect } = wallet;

  const signIn = useCallback(async () => {
    setSignInStep('connecting');
    setError(null);
    try {
      // Ask the wallet which account it will sign with, rather than trusting
      // the one remembered from last time: the user may have switched
      // accounts, or the WalletConnect session may have ended.
      let address = connectedAddress ? await walletChecks.confirmAddress(connectedAddress) : null;
      address ??= await connect();
      if (!address) return; // Picker closed, or connecting failed (the wallet reports why).
      const account = address;
      const signedIn = await signInWithWallet(account, {
        auth: authService,
        signer,
        onStep: (step) => {
          setSignInStep(step);
          if (step === 'signing') {
            void walletChecks
              .appLink(account)
              .then(setWalletApp)
              .catch(() => setWalletApp(null));
          } else {
            setWalletApp(null);
          }
        },
      });
      apply({ walletAddress: signedIn.walletAddress, profile: signedIn.profile });
    } catch (err) {
      setError(signInErrorMessage(err));
    } finally {
      setSignInStep(null);
      setWalletApp(null);
    }
  }, [apply, authService, connect, connectedAddress, signer, walletChecks]);

  const signOut = useCallback(async () => {
    setError(null);
    try {
      await authService.logout();
      apply(null);
      await disconnect().catch(() => {});
    } catch (err) {
      setError(signInErrorMessage(err));
    }
  }, [apply, authService, disconnect]);

  const clearError = useCallback(() => setError(null), []);

  const value = useMemo<SessionState>(
    () => ({
      status,
      walletAddress,
      profile,
      isSigningIn,
      signInStep,
      walletApp,
      error,
      signIn,
      signOut,
      refresh,
      clearError,
    }),
    [
      status,
      walletAddress,
      profile,
      isSigningIn,
      signInStep,
      walletApp,
      error,
      signIn,
      signOut,
      refresh,
      clearError,
    ],
  );
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionState {
  const session = useContext(SessionContext);
  if (!session) throw new Error('useSession must be used inside <SessionProvider>');
  return session;
}
