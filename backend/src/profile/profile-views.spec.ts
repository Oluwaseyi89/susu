import { FakeStorageGateway } from '../../test/support/fake-storage.gateway.js';
import { aCircle, aMember } from '../../test/support/builders.js';
import { ProfileViews } from './profile-views.js';

describe('ProfileViews', () => {
  let storage: FakeStorageGateway;
  let views: ProfileViews;

  beforeEach(() => {
    storage = new FakeStorageGateway();
    views = new ProfileViews(storage);
  });

  describe('summary', () => {
    it('turns the avatar path into its public URL and drops the path', () => {
      expect(views.summary({ displayName: 'Ada', avatarPath: 'avatars/G/a.png' })).toEqual({
        displayName: 'Ada',
        avatarUrl: 'https://storage.test/public/avatars/G/a.png',
      });
    });

    it('keeps nulls, and is null without a user', () => {
      expect(views.summary({ displayName: null, avatarPath: null })).toEqual({
        displayName: null,
        avatarUrl: null,
      });
      expect(views.summary(null)).toBeNull();
      expect(views.summary(undefined)).toBeNull();
    });

    it('has no avatar URL when storage is off', () => {
      storage.configured = false;
      expect(views.summary({ displayName: 'Ada', avatarPath: 'avatars/G/a.png' })).toEqual({
        displayName: 'Ada',
        avatarUrl: null,
      });
    });
  });

  it('presents a member with its profile summary', () => {
    const member = aMember({ profile: { displayName: 'Ada', avatarPath: null } });
    const { profile: _stored, ...rest } = member;
    expect(views.member(member)).toEqual({
      ...rest,
      profile: { displayName: 'Ada', avatarUrl: null },
    });
    expect(views.member(aMember()).profile).toBeNull();
  });

  it("presents a circle with its initiator's profile summary", () => {
    const circle = aCircle({
      initiatorProfile: { displayName: null, avatarPath: 'avatars/x.png' },
    });
    expect(views.circle(circle).initiatorProfile).toEqual({
      displayName: null,
      avatarUrl: 'https://storage.test/public/avatars/x.png',
    });
    expect(views.circle(aCircle()).initiatorProfile).toBeNull();
  });
});
