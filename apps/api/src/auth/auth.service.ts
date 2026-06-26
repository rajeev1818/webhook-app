import {
  Injectable,
  ConflictException,
  UnauthorizedException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import * as bcrypt from 'bcrypt';
import { JwtService } from '@nestjs/jwt';
import { randomBytes } from 'node:crypto';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
  ) {}
  async register(
    orgName: string,
    email: string,
    password: string,
  ): Promise<any> {
    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing) {
      throw new ConflictException('User with this email already exists');
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const user = await this.prisma.$transaction(async (tx) => {
      const org = await tx.organization.create({
        data: { name: orgName },
      });
      return tx.user.create({
        data: {
          email,
          password: hashedPassword,
          orgId: org.id,
        },
      });
    });

    const { password: _removed, ...safeUser } = user;
    return safeUser;
  }

  async login(email: string, password: string): Promise<any> {
    const user = await this.prisma.user.findUnique({
      where: {
        email,
      },
    });
    if (!user) {
      throw new UnauthorizedException('Invalid credentials');
    }
    const isPasswordValid = await bcrypt.compare(password, user.password);
    if (!isPasswordValid) {
      throw new UnauthorizedException('Invalid credentials');
    }
    const accessToken = this.jwtService.sign({
      sub: user.id,
      orgId: user.orgId,
    });
    const rawRefreshToken = randomBytes(32).toString('base64url');

    const refreshTokenHash = await bcrypt.hash(rawRefreshToken, 10);

    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 7);
    const tokenRecord = await this.prisma.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash: refreshTokenHash,
        expiresAt,
      },
    });

    return {
      accessToken,
      refreshToken: `${tokenRecord.id}.${rawRefreshToken}`,
    };
  }

  async refresh(incomingToken: string): Promise<any> {
    const [tokenId, rawSecret] = incomingToken.split('.');

    if (!tokenId || !rawSecret) {
      throw new UnauthorizedException('Invalid token format');
    }

    const tokenRecord = await this.prisma.refreshToken.findUnique({
      where: {
        id: tokenId,
      },
      include: {
        user: true,
      },
    });

    if (!tokenRecord || tokenRecord.revokedAt !== null) {
      throw new UnauthorizedException('Invalid or revoked token');
    }

    if (tokenRecord.expiresAt < new Date()) {
      throw new UnauthorizedException('Refresh token expired');
    }

    const isValid = await bcrypt.compare(rawSecret, tokenRecord.tokenHash);
    if (!isValid) {
      throw new UnauthorizedException('Invalid token');
    }
    const newRawSecret = randomBytes(32).toString('base64url');
    const newSecretHash = await bcrypt.hash(newRawSecret, 10);
    const newExpiresAt = new Date();
    newExpiresAt.setDate(newExpiresAt.getDate() + 7);

    const [newTokenRecord] = await this.prisma.$transaction([
      this.prisma.refreshToken.create({
        data: {
          userId: tokenRecord.userId,
          tokenHash: newSecretHash,
          expiresAt: newExpiresAt,
        },
      }),
      this.prisma.refreshToken.update({
        where: { id: tokenId },
        data: { revokedAt: new Date() },
      }),
    ]);

    const newAccessToken = this.jwtService.sign({
      sub: tokenRecord.user.id,
      orgId: tokenRecord.user.orgId,
    });
    const newRefreshToken = `${newTokenRecord.id}.${newRawSecret}`;
    return {
      accessToken: newAccessToken,
      refreshToken: newRefreshToken,
    };
  }
}
