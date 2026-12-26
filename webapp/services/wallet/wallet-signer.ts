/**
 * Signs Stellar transactions with the connected wallet. Screens and services
 * depend on this interface, so tests can pass a fake instead of a real wallet.
 */
export interface WalletSigner {
  /** Signs a base64 transaction envelope and returns the signed envelope. */
  signTransaction(
    xdr: string,
    options: { address: string; networkPassphrase: string },
  ): Promise<string>;
}

/**
 * Signs through the wallet kit (whichever wallet the user connected: an
 * extension, or a phone app over WalletConnect). Client-only. Failures
 * reject with a WalletError whose message is fit to show.
 */
export const kitWalletSigner: WalletSigner = {
  async signTransaction(xdr, options) {
    const { signWithWallet } = await import('@/services/wallet/wallet-service');
    return signWithWallet(xdr, options);
  },
};
