import { Injectable, NotFoundException } from '@nestjs/common';
import type { ChainEvent } from '../domain/chain-event.js';
import type { Circle } from '../domain/circle.js';
import type { Cycle } from '../domain/cycle.js';
import { type CircleView, type MemberView, ProfileViews } from '../profile/profile-views.js';
import { ChainEventRepository } from '../repositories/chain-event.repository.js';
import { CircleRepository, type ListCirclesParams } from '../repositories/circle.repository.js';
import { CycleRepository } from '../repositories/cycle.repository.js';
import { InviteRepository } from '../repositories/invite.repository.js';
import { MemberRepository } from '../repositories/member.repository.js';

/** An active invitation to an invite-only circle, as the API returns it. */
export interface InviteView {
  walletAddress: string;
  invitedAt: Date;
}

export type GroupDetail = CircleView & {
  members: MemberView[];
  cycles: Cycle[];
};

/** Read-only queries about circles. Depends only on repository interfaces. */
@Injectable()
export class GroupsService {
  constructor(
    private readonly circles: CircleRepository,
    private readonly members: MemberRepository,
    private readonly cycles: CycleRepository,
    private readonly events: ChainEventRepository,
    private readonly invites: InviteRepository,
    private readonly views: ProfileViews,
  ) {}

  /** The public list: invite-only circles are left out. */
  async listGroups(params: ListCirclesParams): Promise<CircleView[]> {
    const circles = await this.circles.list({ ...params, includeInviteOnly: false });
    return circles.map((circle) => this.views.circle(circle));
  }

  async getGroup(address: string): Promise<GroupDetail> {
    const circle = await this.requireCircle(address);
    const [members, cycles] = await Promise.all([
      this.members.listByCircle(address),
      this.cycles.listByCircle(address),
    ]);
    return {
      ...this.views.circle(circle),
      members: members.map((member) => this.views.member(member)),
      cycles,
    };
  }

  /** The circle's members, in rotation order. */
  async getMembers(address: string): Promise<MemberView[]> {
    await this.requireCircle(address);
    const members = await this.members.listByCircle(address);
    return members.map((member) => this.views.member(member));
  }

  /** The circle's cycles so far, oldest first. */
  async getCycles(address: string): Promise<Cycle[]> {
    await this.requireCircle(address);
    return this.cycles.listByCircle(address);
  }

  async getActivity(address: string, limit: number): Promise<ChainEvent[]> {
    await this.requireCircle(address);
    return this.events.listByCircle(address, limit);
  }

  /** Wallets currently invited to the circle (none for open circles). */
  async getInvites(address: string): Promise<InviteView[]> {
    await this.requireCircle(address);
    const invites = await this.invites.listActive(address);
    return invites.map(({ walletAddress, invitedAt }) => ({ walletAddress, invitedAt }));
  }

  private async requireCircle(address: string): Promise<Circle> {
    const circle = await this.circles.findByAddress(address);
    if (!circle) throw new NotFoundException(`Circle ${address} not found`);
    return circle;
  }
}
