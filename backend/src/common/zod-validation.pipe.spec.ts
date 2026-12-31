import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  Body,
  Controller,
  Get,
  type INestApplication,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Server } from 'node:http';
import request from 'supertest';
import { z } from 'zod';
import { courriel, entier, entierParDefaut, zodDto } from './zod-dto';
import { ZodValidationPipe } from './zod-validation.pipe';

class CorpsDto extends zodDto(
  z.strictObject({
    titre: z.string().min(1).max(5),
    duree: entier(1).optional(),
  }),
) {}

class ModifDto extends zodDto(
  z.strictObject({ titre: z.string().optional() }),
) {}

class PageDto extends zodDto(
  z.strictObject({ page: entierParDefaut(1, 1), limit: entier(1).optional() }),
) {}

class SansSchema {
  titre!: string;
}

@Controller()
class EssaiController {
  @Post('corps')
  corps(@Body() dto: CorpsDto) {
    return dto;
  }

  @Patch('modif')
  modif(@Body() dto: ModifDto) {
    return dto;
  }

  @Get('page')
  page(@Query() query: PageDto) {
    return query;
  }

  @Get('un/:id')
  un(@Param('id') id: string, @Query('ref') ref?: string) {
    return { id, ref };
  }

  @Post('sans-schema')
  sansSchema(@Body() dto: SansSchema) {
    return dto;
  }
}

describe('ZodValidationPipe', () => {
  let app: INestApplication<Server>;

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [EssaiController],
    }).compile();
    app = module.createNestApplication<INestApplication<Server>>({
      logger: false,
    });
    app.useGlobalPipes(new ZodValidationPipe());
    await app.init();
  });

  afterAll(() => app.close());

  const http = () => request(app.getHttpServer());

  it('rend le corps validé, un nombre en texte étant converti', async () => {
    await http()
      .post('/corps')
      .send({ titre: 'Nuit', duree: '60' })
      .expect(201, { titre: 'Nuit', duree: 60 });
  });

  it('répond 400 avec une ligne par écart', async () => {
    const reponse = await http()
      .post('/corps')
      .send({ titre: 'trop long', duree: 0, intrus: 1 })
      .expect(400);
    expect((reponse.body as { message: string[] }).message).toEqual([
      'titre : 5 caractère(s) au maximum',
      expect.stringMatching(/^duree : /),
      'intrus : champ inconnu',
    ]);
  });

  it('traite un corps absent comme un objet vide', async () => {
    await http().patch('/modif').expect(200, {});
    await http().post('/corps').expect(400);
  });

  it('applique la valeur par défaut d’une query string', async () => {
    await http().get('/page').expect(200, { page: 1 });
    await http().get('/page?page=3&limit=9').expect(200, { page: 3, limit: 9 });
    await http().get('/page?page=abc').expect(400);
  });

  it('rend une chaîne pour un paramètre isolé, même répété', async () => {
    await http().get('/un/7?ref=a&ref=b').expect(200, { id: '7', ref: 'a,b' });
    await http().get('/un/7').expect(200, { id: '7' });
  });

  it('refuse la requête quand le DTO n’a pas de schéma', async () => {
    await http().post('/sans-schema').send({ titre: 'x' }).expect(500);
  });
});

describe('courriel', () => {
  it.each(['a@b.fr', 'é@x.fr', 'a&b@x.fr', 'a@xn--e1afmkfd.xn--p1ai'])(
    'accepte %s',
    (adresse) => expect(courriel.safeParse(adresse).success).toBe(true),
  );

  it.each(['a@b', 'a..b@x.fr', '.a@x.fr', 'a b@x.fr', 'a@x..fr', 'a@x.fr\n'])(
    'refuse %j',
    (adresse) => expect(courriel.safeParse(adresse).success).toBe(false),
  );
});
