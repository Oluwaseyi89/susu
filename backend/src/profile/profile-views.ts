import { Injectable } from '@nestjs/common';
import type { Circle } from '../domain/circle.js';
import type { Member } from '../domain/member.js';
import type { ProfileSummary, User } from '../domain/user.js';
import { StorageGateway } from '../storage/storage-gateway.js';

/** A user as the API returns it: with the avatar's public URL. */
export interface ProfileView extends User {
  /** Public URL of the avatar, or null when there is none (or storage is off). */
  avatarUrl: string | null;
}

/**
 * What other people see next to a wallet in a circle. Display names are
 * self-chosen, neither unique nor verified, so clients show the address too.
 */
export interface MemberProfileSummary {
  displayName: string | null;
  avatarUrl: string | null;
}

/** A member as the API returns it, with the member's profile summary. */
export type MemberView = Omit<Member, 'profile'> & { profile: MemberProfileSummary | null };

/** A circle as the API returns it, with its initiator's profile summary. */
export type CircleView = Omit<Circle, 'initiatorProfile'> & {
  initiatorProfile: MemberProfileSummary | null;
};

/** Turns stored users into API profiles. */
@Injectable()
export class ProfileViews {
  constructor(private readonly storage: StorageGateway) {}

  present(user: User): ProfileView {
    return {
      ...user,
      avatarUrl: user.avatarPath ? this.storage.publicUrl(user.avatarPath) : null,
    };
  }

  presentOrNull(user: User | null): ProfileView | null {
    return user ? this.present(user) : null;
  }

  /** The public summary of a joined profile; null when the wallet has no user row. */
  summary(profile: ProfileSummary | null | undefined): MemberProfileSummary | null {
    if (!profile) return null;
    return {
      displayName: profile.displayName,
      avatarUrl: profile.avatarPath ? this.storage.publicUrl(profile.avatarPath) : null,
    };
  }

  member({ profile, ...member }: Member): MemberView {
    return { ...member, profile: this.summary(profile) };
  }

  circle({ initiatorProfile, ...circle }: Circle): CircleView {
    return { ...circle, initiatorProfile: this.summary(initiatorProfile) };
  }
}
