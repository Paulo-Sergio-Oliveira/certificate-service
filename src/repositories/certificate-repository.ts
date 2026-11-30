import { Certificate, Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { executeWithResilience } from '../resilience/db-policy';

export interface CreateCertificateInput {
  verificationCode: string;
  recipientName: string;
  recipientEmail: string;
  activityTitle: string;
  activityType: string;
  issuerName: string;
  workloadHours?: number;
  metadata?: Record<string, unknown>;
}

export interface ListCertificatesFilter {
  recipientEmail?: string;
  issuerName?: string;
  activityType?: string;
}

export class CertificateRepository {
  async create(data: CreateCertificateInput): Promise<Certificate> {
    return executeWithResilience(() =>
      prisma.certificate.create({
        data: {
          verificationCode: data.verificationCode,
          recipientName: data.recipientName,
          recipientEmail: data.recipientEmail,
          activityTitle: data.activityTitle,
          activityType: data.activityType,
          issuerName: data.issuerName,
          workloadHours: data.workloadHours,
          metadata: data.metadata ? (data.metadata as Prisma.InputJsonValue) : undefined,
        },
      })
    );
  }

  async findDuplicate(
    recipientEmail: string,
    activityTitle: string,
    issuerName: string
  ): Promise<Certificate | null> {
    return executeWithResilience(() =>
      prisma.certificate.findUnique({
        where: {
          recipientEmail_activityTitle_issuerName: {
            recipientEmail,
            activityTitle,
            issuerName,
          },
        },
      })
    );
  }

  async findMany(filters: ListCertificatesFilter): Promise<Certificate[]> {
    return executeWithResilience(() =>
      prisma.certificate.findMany({
        where: {
          ...(filters.recipientEmail && { recipientEmail: filters.recipientEmail }),
          ...(filters.issuerName && { issuerName: filters.issuerName }),
          ...(filters.activityType && { activityType: filters.activityType }),
        },
        orderBy: { issuedAt: 'desc' },
      })
    );
  }

  async findByVerificationCode(code: string): Promise<Certificate | null> {
    return executeWithResilience(() =>
      prisma.certificate.findUnique({
        where: { verificationCode: code.toUpperCase() },
      })
    );
  }
}