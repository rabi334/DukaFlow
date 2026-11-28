import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { PrismaService } from '../../modules/prisma/prisma.service';
import { MemberStatus } from '@prisma/client';

@Injectable()
export class TenantGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const user = request.user;

    if (!user) {
      throw new UnauthorizedException('User session not established');
    }

    // Resolve target Organization/Workspace:
    // Header 'x-organization-id' OR query parameter OR session active organization
    let orgId = request.headers['x-organization-id'] || request.session?.activeOrganizationId;

    if (!orgId) {
      // Find default active organization for this user
      const defaultMembership = await this.prisma.member.findFirst({
        where: {
          userId: user.id,
          status: MemberStatus.ACTIVE,
        },
        include: { organization: true },
      });

      if (!defaultMembership) {
        throw new ForbiddenException(
          'User does not belong to any active business workspace. Please onboard or request an invitation.',
        );
      }

      request.organization = defaultMembership.organization;
      request.membership = defaultMembership;
      request.branch = await this.resolveBranch(
        request.headers['x-branch-id'],
        defaultMembership.organization.id,
      );
      return true;
    }

    // Verify user belongs to the requested organization and is ACTIVE
    const membership = await this.prisma.member.findUnique({
      where: {
        userId_organizationId: {
          userId: user.id,
          organizationId: String(orgId),
        },
      },
      include: {
        organization: true,
      },
    });

    if (!membership) {
      throw new ForbiddenException(
        'Access denied: You do not have permission or membership in this business workspace',
      );
    }

    if (membership.status !== MemberStatus.ACTIVE) {
      throw new ForbiddenException(
        'Access denied: Your membership in this business is deactivated or pending invitation',
      );
    }

    request.organization = membership.organization;
    request.membership = membership;
    request.branch = await this.resolveBranch(
      request.headers['x-branch-id'],
      membership.organization.id,
    );
    return true;
  }

  private async resolveBranch(
    rawBranchId: string | string[] | undefined,
    organizationId: string,
  ) {
    if (!rawBranchId) return null;
    const branchId = Array.isArray(rawBranchId) ? rawBranchId[0] : String(rawBranchId).trim();
    if (!branchId) return null;

    const branch = await this.prisma.branch.findUnique({
      where: { id: branchId },
    });

    if (!branch || branch.organizationId !== organizationId) {
      throw new ForbiddenException(
        'Access denied: Selected branch does not belong to the active business workspace',
      );
    }

    return branch;
  }
}
