# Certificate Service — Serviço Reutilizável de Certificados (SOA)

Serviço orientado a serviços (SOA) desenvolvido em **TypeScript** para emissão, listagem, validação pública e geração sob demanda de certificados em **PDF**, de forma completamente agnóstica ao domínio do sistema consumidor.

Projetado para ser reutilizado por diferentes plataformas (ambientes de ensino online, sistemas de eventos acadêmicos, palestras e treinamentos corporativos), expondo contrato **REST/OpenAPI** e políticas de resiliência (**Retry** e **Circuit Breaker**).

> Trabalho desenvolvido para a disciplina **QXD0068 - Reuso de Software** (UFC — Campus Quixadá).

---

## Arquitetura e Resiliência

O serviço mantém seu próprio banco de dados isolado e não possui acoplamento com entidades específicas de consumidores (como cursos, turmas ou eventos). A extensibilidade para dados específicos de cada cliente é garantida pelo campo livre `metadata` (`JSONB`).

Para tolerância a falhas na camada de persistência, a biblioteca **Cockatiel** aplica duas políticas combinadas:
1. **Retry (Backoff Exponencial):** Até 3 tentativas antes de falhar uma operação no banco de dados.
2. **Circuit Breaker:** Abre o circuito após 3 falhas consecutivas, retornando `503 Service Unavailable` (`CIRCUIT_OPEN`) para evitar sobrecarga e entrando em estado `HalfOpen` após 15 segundos para testar a recuperação automática.

---

## Tecnologias Utilizadas

- **Linguagem & Runtime:** Node.js + TypeScript
- **Framework HTTP:** Fastify
- **Validação & Documentação:** Zod + Swagger / OpenAPI (`@fastify/swagger` e `@fastify/swagger-ui`)
- **Resiliência:** Cockatiel (`Retry` + `Circuit Breaker`)
- **Geração de PDF:** PDFKit (renderização vetorial em memória, *stateless*)
- **Persistência:** PostgreSQL 16 (Docker) + Prisma ORM 7 (`@prisma/adapter-pg`)

---

## Como Executar o Projeto

### Pré-requisitos
- Node.js 20+
- Docker e Docker Compose

### 1. Instalação e configuração
```bash
git clone [https://github.com/paulo-sergio-oliveira/certificate-service.git](https://github.com/paulo-sergio-oliveira/certificate-service.git)
cd certificate-service
npm install
cp .env.example .env

```

### 2. Subir o banco de dados e aplicar migrações

```bash
docker compose up -d
npx prisma generate
npx prisma migrate deploy

```

### 3. Iniciar o serviço

```bash
npm run dev

```

* **API Base URL:** `http://localhost:3333`
* **Documentação Interativa (Swagger UI):** `http://localhost:3333/docs`
* **Health Check (Estado do Circuit Breaker):** `GET http://localhost:3333/api/v1/health`

---

## Endpoints da API

| Método | Rota | Descrição |
| --- | --- | --- |
| `POST` | `/api/v1/certificates` | Emite um novo certificado e gera um código único (`CERT-AAAA-XXXXXX`). |
| `GET` | `/api/v1/certificates` | Lista certificados com filtros opcionais (`recipientEmail`, `issuerName`, `activityType`). |
| `GET` | `/api/v1/certificates/verify/:code` | Valida publicamente a autenticidade de um certificado pelo código. |
| `GET` | `/api/v1/certificates/:code/pdf` | Gera e retorna o certificado formatado em **PDF** sob demanda. |
| `GET` | `/api/v1/health` | Retorna o status da API e o estado atual do Circuit Breaker (`Closed`, `Open`, `HalfOpen`). |

---

## Demonstração de Reuso em Sistemas Externos

Para comprovar o baixo acoplamento e o reuso em múltiplos contextos sem alterar o código do serviço, foram desenvolvidos dois sistemas clientes independentes em repositórios próprios (além dos scripts CLI na pasta `examples/`):

1. **WTISC Events Web (Portal de Eventos Acadêmicos):**
* **Repositório:** `https://github.com/paulo-sergio-oliveira/wtisc-events-web`
* **Contexto:** Emissão e listagem de certificados de palestras e workshops (`LECTURE`, `WORKSHOP`), enviando metadados de local e palestrante, com download direto do PDF.


2. **TechTrain Portal (Treinamentos Corporativos & Validador Público):**
* **Repositório:** `https://github.com/paulo-sergio-oliveira/techtrain-portal`
* **Contexto:** Emissão de certificados de capacitação (`TRAINING`) com metadados de turma e modalidade, além de um validador público cruzado capaz de autenticar e baixar o PDF de certificados emitidos por qualquer sistema integrado.



### Scripts CLI de Integração Resiliente (`examples/`)

Também é possível testar um cliente TypeScript encapsulado com `Retry + Circuit Breaker` no lado consumidor via terminal:

```bash
npm run demo:events
npm run demo:eduhub

```

---

## Simulação de Falha (Retry + Circuit Breaker)

Para validar o comportamento sob indisponibilidade do banco de dados:

1. Pare o container do PostgreSQL: `docker stop certificates-db`
2. Realize requisições via Swagger ou por um dos sistemas clientes para observar as tentativas de `Retry` nos logs e a abertura do `Circuit Breaker` (`HTTP 503 - CIRCUIT_OPEN`).
3. Restaure o banco com `docker start certificates-db`, aguarde 15 segundos e faça uma nova consulta para observar o fechamento automático do circuito (`Closed`).