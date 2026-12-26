import { describe, expect, it } from 'vitest';
import type { GroupDetail } from '@/lib/domain/types';
import { personLabel, personName, profilesOf } from '@/lib/people';
import { shortAddress } from '@/lib/stellar/address';

const ADA = 'GAOJPK5UUKDMTLB4P7HSTVXWNYWJCKIAEC5DXIOTQACYK54VWLE6SKQB';
const ME = 'GDKDGRR2PGJDDJDCTCR5KBIDD2IZPZPQNHILJ3WWPBHKISSODRR4W7RK';

describe('personName', () => {
  it('uses the display name, keeping the short address beside it', () => {
    expect(personName(ADA, { displayName: 'Ada', avatarUrl: null })).toEqual({
      name: 'Ada',
      address: shortAddress(ADA),
    });
  });

  it('falls back to the short address alone without a name', () => {
    for (const profile of [null, undefined, { displayName: null, avatarUrl: null }]) {
      expect(personName(ADA, profile)).toEqual({ name: shortAddress(ADA), address: null });
    }
  });

  it('ignores a blank name', () => {
    expect(personName(ADA, { displayName: '   ', avatarUrl: null }).name).toBe(shortAddress(ADA));
  });

  it('says "You" for the viewer, even with a name set', () => {
    expect(personName(ME, { displayName: 'Seyi', avatarUrl: null }, ME)).toEqual({
      name: 'You',
      address: null,
    });
  });
});

describe('personLabel', () => {
  it('joins name and address in one string', () => {
    expect(personLabel(ADA, { displayName: 'Ada', avatarUrl: null })).toBe(
      `Ada · ${shortAddress(ADA)}`,
    );
    expect(personLabel(ADA, null)).toBe(shortAddress(ADA));
    expect(personLabel(ME, null, ME)).toBe('You');
  });
});

describe('profilesOf', () => {
  it("indexes a circle's member and creator profiles by wallet", () => {
    const ada = { displayName: 'Ada', avatarUrl: 'https://img/ada.png' };
    const me = { displayName: 'Seyi', avatarUrl: null };
    const group = {
      initiatorAddress: ME,
      initiatorProfile: me,
      members: [
        { walletAddress: ADA, profile: ada },
        { walletAddress: 'GOTHER', profile: undefined },
      ],
    } as unknown as GroupDetail;

    const profiles = profilesOf(group);
    expect(profiles.get(ADA)).toEqual(ada);
    expect(profiles.get(ME)).toEqual(me);
    expect(profiles.has('GOTHER')).toBe(false);
  });
});
