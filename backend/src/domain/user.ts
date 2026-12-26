/** Anyone who has created, joined or signed in to a circle. */
export interface User {
  /** Stellar account address (G...). */
  walletAddress: string;
  displayName: string | null;
  /** Path of the avatar image in Supabase Storage. */
  avatarPath: string | null;
  createdAt: Date;
  updatedAt: Date;
}

/** Fields a caller may set on a user. Omitted fields are left unchanged. */
export interface UserProfile {
  walletAddress: string;
  displayName?: string | null;
  avatarPath?: string | null;
}

/**
 * The public part of a wallet's profile, as stored: what other people see
 * next to the wallet in a circle. Read through the members/circles foreign
 * keys to users, so it comes with the row, not from an extra query.
 */
export interface ProfileSummary {
  displayName: string | null;
  /** Path of the avatar image in Supabase Storage. */
  avatarPath: string | null;
}
