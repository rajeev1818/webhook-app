import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import {
  PostgreSqlContainer,
  StartedPostgreSqlContainer,
} from '@testcontainers/postgresql';
import { execSync } from 'node:child_process';
import { App } from 'supertest/types';
import { AppModule } from './../src/app.module.js';

describe('Auth (e2e)', () => {
  let app: INestApplication<App>;
  let container: StartedPostgreSqlContainer;

  beforeAll(async () => {
    container = await new PostgreSqlContainer('postgres:16').start();
    process.env.DATABASE_URL = container.getConnectionUri();
    process.env.JWT_SECRET = 'test-secret';

    execSync('npx prisma migrate deploy', {
      env: { ...process.env },
    });

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();
  }, 60_000);

  it('POST /auth/register -> create user and org', async () => {
    const res = await request(app.getHttpServer())
      .post('/auth/register')
      .send({ orgName: 'Acme', email: 'test@acme.com', password: 'secret123' })
      .expect(201);

    expect(res.body.email).toBe('test@acme.com');
    expect(res.body.password).toBeUndefined();
  });

  afterAll(async () => {
    await app.close();
    await container.stop();
  });
});

