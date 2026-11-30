import { Certificate } from '@prisma/client';
import {
  CertificateRepository,
  ListCertificatesFilter,
} from '../repositories/certificate-repository';
import { generateVerificationCode } from '../utils/code-generator';
import { generateCertificatePdfBuffer } from '../utils/pdf-generator';

export interface IssueCertificateCommand {
  recipientName: string;
  recipientEmail: string;
  activityTitle: string;
  activityType: string;
  issuerName: string;
  workloadHours?: number;
  metadata?: Record<string, unknown>;
}

export class DuplicateCertificateError extends Error {
  constructor(public readonly existingCertificate: Certificate) {
    super(
      `Certificado já emitido anteriormente com o código ${existingCertificate.verificationCode}.`
    );
    this.name = 'DuplicateCertificateError';
  }
}

export class CertificateNotFoundError extends Error {
  constructor(code: string) {
    super(`Nenhum certificado encontrado com o código ${code}.`);
    this.name = 'CertificateNotFoundError';
  }
}

export class CertificateEmissionService {
  constructor(private readonly repository: CertificateRepository) {}

  async issue(command: IssueCertificateCommand): Promise<Certificate> {
    const existing = await this.repository.findDuplicate(
      command.recipientEmail,
      command.activityTitle,
      command.issuerName
    );

    if (existing) {
      throw new DuplicateCertificateError(existing);
    }

    const verificationCode = generateVerificationCode();

    return this.repository.create({
      ...command,
      verificationCode,
    });
  }

  async list(filters: ListCertificatesFilter): Promise<Certificate[]> {
    return this.repository.findMany(filters);
  }

  async verify(code: string): Promise<Certificate> {
    const certificate = await this.repository.findByVerificationCode(code);
    if (!certificate) {
      throw new CertificateNotFoundError(code);
    }
    return certificate;
  }

  async generatePdf(code: string): Promise<{ buffer: Buffer; verificationCode: string }> {
    const certificate = await this.verify(code);

    const buffer = await generateCertificatePdfBuffer({
      verificationCode: certificate.verificationCode,
      recipientName: certificate.recipientName,
      activityTitle: certificate.activityTitle,
      activityType: certificate.activityType,
      issuerName: certificate.issuerName,
      workloadHours: certificate.workloadHours,
      issuedAt: certificate.issuedAt,
    });

    return { buffer, verificationCode: certificate.verificationCode };
  }
}