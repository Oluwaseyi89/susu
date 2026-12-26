import type { Circle, GroupDetail, Member, ProfileSummary } from '@/lib/domain/types';
import { shortAddress } from '@/lib/stellar/address';

/** Profiles by wallet address, from data already loaded with a circle. */
export type ProfileLookup = ReadonlyMap<string, ProfileSummary>;

/**
 * How to name a wallet: "You" for the viewer, else its display name with the
 * short address beside it (names are neither unique nor verified), else the
 * short address alone.
 */
export function personName(
  walletAddress: string,
  profile: ProfileSummary | null | undefined,
  viewer?: string | null,
): { name: string; address: string | null } {
  if (viewer && walletAddress === viewer) return { name: 'You', address: null };
  const displayName = profile?.displayName?.trim();
  return displayName
    ? { name: displayName, address: shortAddress(walletAddress) }
    : { name: shortAddress(walletAddress), address: null };
}

/** `personName` as one string, e.g. "Ada · GAOJ…SKQB", "GAOJ…SKQB" or "You". */
export function personLabel(
  walletAddress: string,
  profile: ProfileSummary | null | undefined,
  viewer?: string | null,
): string {
  const { name, address } = personName(walletAddress, profile, viewer);
  return address ? `${name} · ${address}` : name;
}

/** The member and creator profiles a circle came with, by wallet. */
export function profilesOf(
  group: Pick<GroupDetail, 'members' | 'initiatorAddress' | 'initiatorProfile'>,
): ProfileLookup {
  const profiles = new Map<string, ProfileSummary>();
  if (group.initiatorProfile) profiles.set(group.initiatorAddress, group.initiatorProfile);
  for (const member of group.members) {
    if (member.profile) profiles.set(member.walletAddress, member.profile);
  }
  return profiles;
}

/** A wallet with the profile it came with: what avatars and names need. */
export interface Person {
  walletAddress: string;
  profile?: ProfileSummary | null;
}

export const memberPerson = (member: Member): Person => ({
  walletAddress: member.walletAddress,
  profile: member.profile,
});

export const creatorPerson = (circle: Circle): Person => ({
  walletAddress: circle.initiatorAddress,
  profile: circle.initiatorProfile,
});
