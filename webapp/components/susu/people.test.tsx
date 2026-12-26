import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { GroupDetailScreen } from '@/components/susu/screens';
import { Avatar, GroupCard, MembersList } from '@/components/susu/shared';
import { buildSampleData, SAMPLE_CIRCLES, SAMPLE_WALLETS } from '@/lib/sample-data';
import { shortAddress } from '@/lib/stellar/address';
import { fakeServices, InMemoryCirclesService } from '@/test/fixtures/circles';
import { renderWithServices } from '@/test/render';

vi.mock('next/navigation', () => ({
  usePathname: () => '/groups',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

const { you, kofi } = SAMPLE_WALLETS;
const KOFI = { displayName: 'Kofi', avatarUrl: 'https://storage.test/kofi.png' };

/** Sample data where Kofi has a name and avatar, and you have a name. */
function dataWithProfiles() {
  const data = buildSampleData();
  for (const group of data.groups) {
    for (const member of group.members) {
      if (member.walletAddress === kofi) member.profile = KOFI;
      if (member.walletAddress === you) member.profile = { displayName: 'Me', avatarUrl: null };
    }
    if (group.initiatorAddress === kofi) group.initiatorProfile = KOFI;
  }
  return data;
}

describe('Avatar', () => {
  it("shows the wallet's avatar image, named for screen readers", () => {
    render(<Avatar address={kofi} profile={KOFI} />);
    const image = screen.getByRole('img', { name: 'Kofi' });
    expect(image).toHaveAttribute('src', KOFI.avatarUrl);
  });

  it('falls back to the initials when there is no image, or it fails to load', () => {
    const { container, rerender } = render(<Avatar address={kofi} />);
    expect(container.textContent).toBe(kofi.slice(1, 3));

    rerender(<Avatar address={kofi} profile={KOFI} />);
    fireEvent.error(screen.getByRole('img'));
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(container.textContent).toBe(kofi.slice(1, 3));
  });
});

describe('MembersList', () => {
  it('shows display names with the short address, and "You" for the viewer', () => {
    const data = dataWithProfiles();
    const group = data.groups.find((g) => g.members.some((m) => m.walletAddress === kofi))!;
    render(<MembersList circle={group} viewer={you} />);

    const list = screen.getByRole('list', { name: 'Members in payout order' });
    const kofiRow = within(list).getByText('Kofi').closest('li')!;
    expect(kofiRow).toHaveTextContent(shortAddress(kofi));
    expect(within(kofiRow).getByRole('img', { name: 'Kofi' })).toBeInTheDocument();
    // The viewer is "You", not their own display name.
    const youRow = within(list).getByText('You').closest('li')!;
    expect(youRow).not.toHaveTextContent('Me');
  });
});

describe('GroupCard', () => {
  it("names the circle's creator", () => {
    const data = dataWithProfiles();
    const circle = { ...data.groups[0], initiatorAddress: kofi, initiatorProfile: KOFI };
    render(<GroupCard circle={circle} viewer={you} />);
    expect(screen.getByText('Kofi')).toBeInTheDocument();
    expect(
      screen.getByText(new RegExp(shortAddress(kofi).replace('.', '\\.'))),
    ).toBeInTheDocument();
  });

  it('says "by You" for your own circle and the short address without a name', () => {
    const data = buildSampleData();
    const circle = { ...data.groups[0], initiatorAddress: you, initiatorProfile: null };
    const { rerender } = render(<GroupCard circle={circle} viewer={you} />);
    expect(screen.getByText('You')).toBeInTheDocument();
    rerender(<GroupCard circle={{ ...circle, initiatorAddress: kofi }} viewer={you} />);
    expect(screen.getByText(shortAddress(kofi))).toBeInTheDocument();
  });
});

describe('GroupDetailScreen with profiles', () => {
  it('shows member names and avatars from the circle data, with no extra requests', async () => {
    const data = dataWithProfiles();
    const circles = new InMemoryCirclesService(data);
    const group = data.groups.find((g) => g.address === SAMPLE_CIRCLES.active)!;
    expect(group.members.some((m) => m.walletAddress === kofi)).toBe(true);
    const getWallet = vi.fn();
    renderWithServices(<GroupDetailScreen id={SAMPLE_CIRCLES.active} />, {
      services: { ...fakeServices(), circles, members: { getWallet } },
    });

    const members = await screen.findByRole('list', { name: 'Members in payout order' });
    expect(within(members).getByText('Kofi')).toBeInTheDocument();
    expect(screen.getAllByRole('img', { name: 'Kofi' }).length).toBeGreaterThan(0);
    expect(getWallet).not.toHaveBeenCalled();
  });
});
