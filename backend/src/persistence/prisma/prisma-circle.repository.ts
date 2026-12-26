import { Injectable } from '@nestjs/common';
import type { Circle } from '../../domain/circle.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { CircleRepository, type ListCirclesParams } from '../../repositories/circle.repository.js';
import { circleData, connectUser, profileSummarySelect, toCircle } from './mappers.js';

/** Joins the initiator's profile through circles.initiator_address → users. */
const withInitiator = { initiator: { select: profileSummarySelect } } as const;

@Injectable()
export class PrismaCircleRepository extends CircleRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async findByAddress(address: string) {
    const row = await this.prisma.db.circle.findUnique({
      where: { address },
      include: withInitiator,
    });
    return row ? toCircle(row) : null;
  }

  async list({ limit, offset, includeInviteOnly = false }: ListCirclesParams) {
    const rows = await this.prisma.db.circle.findMany({
      where: includeInviteOnly ? {} : { inviteOnly: false },
      orderBy: { createdAt: 'desc' },
      take: limit,
      skip: offset,
      include: withInitiator,
    });
    return rows.map(toCircle);
  }

  async listAddresses() {
    const rows = await this.prisma.db.circle.findMany({
      select: { address: true },
      orderBy: { createdLedger: 'asc' },
    });
    return rows.map((row) => row.address);
  }

  async listUnfinished() {
    const rows = await this.prisma.db.circle.findMany({
      where: { status: { not: 'COMPLETED' } },
      orderBy: { createdLedger: 'asc' },
    });
    return rows.map(toCircle);
  }

  async listByInitiator(walletAddress: string) {
    const rows = await this.prisma.db.circle.findMany({
      where: { initiatorAddress: walletAddress },
      orderBy: { createdAt: 'desc' },
      include: withInitiator,
    });
    return rows.map(toCircle);
  }

  async listByAddresses(addresses: string[]) {
    if (addresses.length === 0) return [];
    const rows = await this.prisma.db.circle.findMany({
      where: { address: { in: addresses } },
      include: withInitiator,
    });
    return rows.map(toCircle);
  }

  async upsert(circle: Circle) {
    const data = circleData(circle);
    await this.prisma.db.circle.upsert({
      where: { address: circle.address },
      create: { address: circle.address, ...data, initiator: connectUser(circle.initiatorAddress) },
      update: { ...data, initiator: connectUser(circle.initiatorAddress) },
    });
  }
}
