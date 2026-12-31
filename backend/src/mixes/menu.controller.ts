import { Controller, forwardRef, Get, Inject, UseGuards } from '@nestjs/common';
import { OptionalUserId } from '../auth/decorators/current-user.decorator';
import { OptionalJwtAuthGuard } from '../auth/guards/optional-jwt-auth.guard';
import { IncongruesSyncService } from '../incongrues/incongrues.sync.service';
import { PlaylistSyncService } from '../playlists/playlist-sync.service';
import { MenuService } from './menu.service';

/** Les listes de l'accueil. À déclarer avant `MixesController`, dont `:id` prendrait ces adresses. */
@Controller('mixes')
export class MenuController {
  constructor(
    private readonly menu: MenuService,
    @Inject(forwardRef(() => IncongruesSyncService))
    private readonly incongruesSync: IncongruesSyncService,
    @Inject(forwardRef(() => PlaylistSyncService))
    private readonly playlistSync: PlaylistSyncService,
  ) {}

  @Get('menu')
  @UseGuards(OptionalJwtAuthGuard)
  findToday(@OptionalUserId() currentUserId?: string) {
    return this.menu.findToday(currentUserId);
  }

  @Get('random')
  @UseGuards(OptionalJwtAuthGuard)
  findRandom(@OptionalUserId() currentUserId?: string) {
    return this.menu.findRandom(currentUserId);
  }

  @Get('arrivals')
  listArrivals() {
    // L'accueil ne lit plus `GET /mixes`, qui porte le même rattrapage : sans
    // ces deux lignes, une visite n'irait plus chercher les nouveaux mix.
    // Détaché, comme là-bas : la page n'attend ni le forum ni les sources.
    void this.incongruesSync.syncAllRattrapageHoraire().catch(() => undefined);
    void this.playlistSync.refreshDue();
    return this.menu.listArrivals();
  }
}
