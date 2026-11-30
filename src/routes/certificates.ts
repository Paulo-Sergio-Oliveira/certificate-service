import { FastifyInstance } from 'fastify';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import { BrokenCircuitError } from 'cockatiel';
import { z } from 'zod';
import { CertificateRepository } from '../repositories/certificate-repository';
import {
  CertificateEmissionService,
  CertificateNotFoundError,
  DuplicateCertificateError,
} from '../services/certificate-emission';

const certificateResponseSchema = z.object({
  id: z.string().uuid(),
  verificationCode: z.string(),
  recipientName: z.string(),
  recipientEmail: z.string(),
  activityTitle: z.string(),
  activityType: z.string(),
  issuerName: z.string(),
  workloadHours: z.number().nullable(),
  issuedAt: z.string(),
  metadata: z.record(z.string(), z.unknown()).nullable(),
});

const errorResponseSchema = z.object({
  error: z.string(),
  message: z.string(),
});

function formatCertificate(cert: any) {
  return {
    ...cert,
    issuedAt: cert.issuedAt.toISOString(),
    metadata: (cert.metadata as Record<string, unknown>) ?? null,
  };
}

function handleInfrastructureError(err: unknown, reply: any, fallbackMessage: string) {
  const isCircuitOpen = err instanceof BrokenCircuitError;
  return reply.status(503).send({
    error: isCircuitOpen ? 'CIRCUIT_OPEN' : 'DATABASE_UNAVAILABLE',
    message: isCircuitOpen
      ? 'Circuito aberto: o serviço de persistência está temporariamente indisponível.'
      : fallbackMessage,
  });
}

export async function certificateRoutes(app: FastifyInstance) {
  const server = app.withTypeProvider<ZodTypeProvider>();

  // Injeção de dependência: Rota -> Emissão -> Repositório
  const repository = new CertificateRepository();
  const emissionService = new CertificateEmissionService(repository);

  // 1. Emitir certificado
  server.post(
    '/api/v1/certificates',
    {
      schema: {
        tags: ['Certificados'],
        summary: 'Emite um novo certificado genérico (bloqueia duplicidades)',
        body: z.object({
          recipientName: z.string().min(2),
          recipientEmail: z.string().email(),
          activityTitle: z.string().min(2),
          activityType: z.string().min(2).default('COURSE'),
          issuerName: z.string().min(2),
          workloadHours: z.number().int().positive().optional(),
          metadata: z.record(z.string(), z.unknown()).optional(),
        }),
        response: {
          201: certificateResponseSchema,
          409: errorResponseSchema,
          503: errorResponseSchema,
        },
      },
    },
    async (request, reply) => {
      try {
        const created = await emissionService.issue(request.body);
        return reply.status(201).send(formatCertificate(created));
      } catch (err) {
        if (err instanceof DuplicateCertificateError) {
          return reply.status(409).send({
            error: 'CERTIFICATE_ALREADY_EXISTS',
            message: err.message,
          });
        }
        return handleInfrastructureError(
          err,
          reply,
          'Falha ao emitir certificado após múltiplas tentativas.'
        );
      }
    }
  );

  // 2. Listar certificados
  server.get(
    '/api/v1/certificates',
    {
      schema: {
        tags: ['Certificados'],
        summary: 'Lista certificados emitidos (filtrável por e-mail, emissor ou tipo)',
        querystring: z.object({
          recipientEmail: z.string().email().optional(),
          issuerName: z.string().optional(),
          activityType: z.string().optional(),
        }),
        response: {
          200: z.array(certificateResponseSchema),
          503: errorResponseSchema,
        },
      },
    },
    async (request, reply) => {
      try {
        const certificates = await emissionService.list(request.query);
        return reply.status(200).send(certificates.map(formatCertificate));
      } catch (err) {
        return handleInfrastructureError(
          err,
          reply,
          'Não foi possível consultar os certificados no momento.'
        );
      }
    }
  );

  // 3. Validar certificado pelo código
  server.get(
    '/api/v1/certificates/verify/:code',
    {
      schema: {
        tags: ['Certificados'],
        summary: 'Valida a autenticidade de um certificado pelo código',
        params: z.object({
          code: z.string().min(4),
        }),
        response: {
          200: z.object({
            valid: z.boolean(),
            certificate: certificateResponseSchema,
          }),
          404: errorResponseSchema,
          503: errorResponseSchema,
        },
      },
    },
    async (request, reply) => {
      try {
        const certificate = await emissionService.verify(request.params.code);
        return reply.status(200).send({
          valid: true,
          certificate: formatCertificate(certificate),
        });
      } catch (err) {
        if (err instanceof CertificateNotFoundError) {
          return reply.status(404).send({
            error: 'CERTIFICATE_NOT_FOUND',
            message: err.message,
          });
        }
        return handleInfrastructureError(
          err,
          reply,
          'Serviço temporariamente indisponível para validação.'
        );
      }
    }
  );

  // 4. Gerar e baixar PDF
  server.get(
    '/api/v1/certificates/:code/pdf',
    {
      schema: {
        tags: ['Certificados'],
        summary: 'Gera e retorna o certificado em formato PDF',
        params: z.object({
          code: z.string().min(4),
        }),
        response: {
          404: errorResponseSchema,
          503: errorResponseSchema,
        },
      },
    },
    async (request, reply) => {
      try {
        const { buffer, verificationCode } = await emissionService.generatePdf(
          request.params.code
        );

        return reply
          .header('Content-Type', 'application/pdf')
          .header('Content-Disposition', `inline; filename="${verificationCode}.pdf"`)
          .send(buffer as any);
      } catch (err) {
        if (err instanceof CertificateNotFoundError) {
          return reply.status(404).send({
            error: 'CERTIFICATE_NOT_FOUND',
            message: err.message,
          });
        }
        return handleInfrastructureError(
          err,
          reply,
          'Serviço temporariamente indisponível para geração do PDF.'
        );
      }
    }
  );
}