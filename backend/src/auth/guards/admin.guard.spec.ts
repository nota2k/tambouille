import { Controller, Get, UseGuards } from '@nestjs/common';
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

// `UsersController` sert ici au refus du profil : ses envois de fichiers
// n'ont rien à faire avec R2.
vi.mock('../../common/upload.utils', () => ({
  r2StorageFor: vi.fn().mockReturnValue(undefined),
  fileFilterFor: vi.fn().mockReturnValue(undefined),
  IMAGE_MIME_TYPES: [],
}));

import {
  monterControleurs,
  USER_ID,
  type Client,
} from '../../../test/http-harness';
import { IncongruesVerificationService } from '../../incongrues/incongrues.verification.service';
import { PrismaService } from '../../prisma/prisma.service';
import { StoredFilesService } from '../../stored-files/stored-files.service';
import { UsersController } from '../../users/users.controller';
import { UsersService } from '../../users/users.service';
import { AdminGuard } from './admin.guard';
import { JwtAuthGuard } from './jwt-auth.guard';

@Controller('essai')
class EssaiController {
  @Get()
  @UseGuards(JwtAuthGuard, AdminGuard)
  lire() {
    return { ok: true };
  }
}

describe('AdminGuard', () => {
  let client: Client;
  const prisma = { user: { findUnique: vi.fn(), update: vi.fn() } };

  beforeAll(async () => {
    client = await monterControleurs(
      [EssaiController, UsersController],
      [
        { provide: PrismaService, useValue: prisma },
        UsersService,
        { provide: StoredFilesService, useValue: {} },
        { provide: IncongruesVerificationService, useValue: {} },
      ],
    );
  });
  afterAll(() => client.fermer());
  beforeEach(() => {
    prisma.user.findUnique.mockReset();
    prisma.user.update.mockReset();
  });

  it('sans session, répond 401 sans lire la base', async () => {
    await client.anonyme('get', '/essai').expect(401);
    expect(prisma.user.findUnique).not.toHaveBeenCalled();
  });

  it.each([
    ['un compte ordinaire', { isAdmin: false }],
    ['un compte supprimé', null],
  ])('répond 403 à %s', async (_qui, compte) => {
    prisma.user.findUnique.mockResolvedValue(compte);
    await client.connecte('get', '/essai').expect(403);
  });

  it('laisse passer un administrateur', async () => {
    prisma.user.findUnique.mockResolvedValue({ isAdmin: true });
    await client.connecte('get', '/essai').expect(200);
    expect(prisma.user.findUnique).toHaveBeenCalledWith({
      where: { id: USER_ID },
      select: { isAdmin: true },
    });
  });

  it('retire le droit au jeton déjà émis, dès que la base le dit', async () => {
    prisma.user.findUnique.mockResolvedValueOnce({ isAdmin: true });
    prisma.user.findUnique.mockResolvedValue({ isAdmin: false });
    await client.connecte('get', '/essai').expect(200);
    await client.connecte('get', '/essai').expect(403);
  });

  it('ne se donne pas par le profil', async () => {
    await client
      .connecte('patch', '/users/me')
      .send({ isAdmin: true })
      .expect(400);
    expect(prisma.user.update).not.toHaveBeenCalled();
  });
});
