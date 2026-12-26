import type { ProfileSummary } from './user.js';

/** A member's standing in one circle. */
export interface Member {
  circleAddress: string;
  /** Stellar account address (G...). */
  walletAddress: string;
  /** Place in the payout rotation, from 0. */
  position: number;
  /** Stake still held by the contract, as a decimal string. */
  stake: string;
  paidOut: boolean;
  missedCount: number;
  joinedAt: Date;
  /**
   * The member's profile, joined in on reads (null when the wallet has no
   * user row). Ignored on writes.
   */
  profile?: ProfileSummary | null;
}
