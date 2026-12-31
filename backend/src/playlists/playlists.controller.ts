import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Request, Response } from 'express';
import {
  CurrentUserId,
  OptionalUserId,
} from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { OptionalJwtAuthGuard } from '../auth/guards/optional-jwt-auth.guard';
import {
  COVER_MAX_BYTES,
  fileFilterFor,
  IMAGE_MIME_TYPES,
  r2StorageFor,
  type UploadedFile as R2File,
} from '../common/upload.utils';
import { FeedsService } from '../feeds/feeds.service';
import { serveFeed } from '../feeds/serve-feed';
import { PaginationDto } from '../users/dto/pagination.dto';
import { AddMixDto } from './dto/add-mix.dto';
import { CreatePlaylistDto } from './dto/create-playlist.dto';
import { LinkSourceDto } from './dto/link-source.dto';
import { MoveMixDto } from './dto/move-mix.dto';
import { MyPlaylistsDto } from './dto/my-playlists.dto';
import { UpdatePlaylistDto } from './dto/update-playlist.dto';
import { PlaylistSourceService } from './playlist-source.service';
import { PlaylistSyncService } from './playlist-sync.service';
import { PlaylistsService } from './playlists.service';

function coverInterceptor() {
  return FileInterceptor('cover', {
    storage: r2StorageFor('covers'),
    fileFilter: fileFilterFor(IMAGE_MIME_TYPES),
    limits: { fileSize: COVER_MAX_BYTES },
  });
}

@Controller('playlists')
export class PlaylistsController {
  constructor(
    private readonly playlistsService: PlaylistsService,
    private readonly sources: PlaylistSourceService,
    private readonly sync: PlaylistSyncService,
  ) {}

  // Declared before ':id' so "me" is not swallowed by the id route.
  @Get('me')
  @UseGuards(JwtAuthGuard)
  listMine(@CurrentUserId() userId: string, @Query() query: MyPlaylistsDto) {
    return this.playlistsService.listMine(userId, query.mixId);
  }

  /** Préfixée comme pour les mix : sans cela, une playlist intitulée « Mixes »
   *  ou « RSS » aurait l'adresse d'une des routes ci-dessous. */
  @Get('by-slug/:username/:slug')
  @UseGuards(OptionalJwtAuthGuard)
  async findBySlug(
    @Param('username') username: string,
    @Param('slug') slug: string,
    @OptionalUserId() currentUserId?: string,
  ) {
    const playlist = await this.playlistsService.findBySlug(
      username,
      slug,
      currentUserId,
    );
    // Détaché : la page n'attend pas la source. Ne lève jamais.
    void this.sync.refreshPlaylist(playlist.id);
    return playlist;
  }

  @Get(':id')
  @UseGuards(OptionalJwtAuthGuard)
  async findOne(
    @Param('id') id: string,
    @OptionalUserId() currentUserId?: string,
  ) {
    const playlist = await this.playlistsService.findOne(id, currentUserId);
    void this.sync.refreshPlaylist(playlist.id);
    return playlist;
  }

  @Get(':id/mixes')
  @UseGuards(OptionalJwtAuthGuard)
  listMixes(
    @Param('id') id: string,
    @Query() query: PaginationDto,
    @OptionalUserId() currentUserId?: string,
  ) {
    return this.playlistsService.listMixes(id, query, currentUserId);
  }

  @Post()
  @UseGuards(JwtAuthGuard)
  @UseInterceptors(coverInterceptor())
  create(
    @CurrentUserId() userId: string,
    @Body() dto: CreatePlaylistDto,
    @UploadedFile() cover?: R2File,
  ) {
    return this.playlistsService.create(userId, dto, cover?.key);
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard)
  @UseInterceptors(coverInterceptor())
  update(
    @Param('id') id: string,
    @CurrentUserId() userId: string,
    @Body() dto: UpdatePlaylistDto,
    @UploadedFile() cover?: R2File,
  ) {
    return this.playlistsService.update(id, userId, dto, cover?.key);
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id') id: string, @CurrentUserId() userId: string) {
    return this.playlistsService.remove(id, userId);
  }

  @Post(':id/mixes')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  addMix(
    @Param('id') id: string,
    @CurrentUserId() userId: string,
    @Body() dto: AddMixDto,
  ) {
    return this.playlistsService.addMix(id, userId, dto.mixId);
  }

  @Delete(':id/mixes/:mixId')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  removeMix(
    @Param('id') id: string,
    @Param('mixId') mixId: string,
    @CurrentUserId() userId: string,
  ) {
    return this.playlistsService.removeMix(id, userId, mixId);
  }

  @Put(':id/mixes/:mixId/position')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  moveMix(
    @Param('id') id: string,
    @Param('mixId') mixId: string,
    @CurrentUserId() userId: string,
    @Body() dto: MoveMixDto,
  ) {
    return this.playlistsService.moveMix(id, userId, mixId, dto.before);
  }

  @Post(':id/follow')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  follow(@Param('id') id: string, @CurrentUserId() userId: string) {
    return this.playlistsService.follow(id, userId);
  }

  @Delete(':id/follow')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  unfollow(@Param('id') id: string, @CurrentUserId() userId: string) {
    return this.playlistsService.unfollow(id, userId);
  }

  @Put(':id/source')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  linkSource(
    @Param('id') id: string,
    @CurrentUserId() userId: string,
    @Body() dto: LinkSourceDto,
  ) {
    return this.sources.link(id, userId, dto.url);
  }

  @Delete(':id/source')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  unlinkSource(@Param('id') id: string, @CurrentUserId() userId: string) {
    return this.sources.unlink(id, userId);
  }
}

/**
 * Le flux d'une playlist. Ici et non dans `FeedsController` : le lire fait
 * aussi relire la source.
 *
 * `/channels/:id/rss` est l'adresse qu'avaient les chaînes, devenues playlists
 * avec leur identifiant. Des clients y sont abonnés, et tous ne suivent pas une
 * redirection : elle sert le même document.
 */
@Controller()
export class PlaylistFeedController {
  constructor(
    private readonly feeds: FeedsService,
    private readonly sync: PlaylistSyncService,
  ) {}

  @Get(['playlists/:id/rss', 'channels/:id/rss'])
  async rss(
    @Param('id') id: string,
    @Req() request: Request,
    @Res() response: Response,
    @Headers('if-none-match') ifNoneMatch?: string,
  ) {
    await serveFeed(request, response, ifNoneMatch, (context) =>
      this.feeds.playlist(id, context),
    );
    void this.sync.refreshPlaylist(id);
  }
}

/** Les listes de playlists d'un compte. Ici et non dans `UsersController` :
 *  toutes les routes des playlists tiennent dans ce module. */
@Controller('users')
export class UserPlaylistsController {
  constructor(private readonly playlistsService: PlaylistsService) {}

  @Get(':username/playlists')
  @UseGuards(OptionalJwtAuthGuard)
  listByUser(
    @Param('username') username: string,
    @Query() query: PaginationDto,
    @OptionalUserId() currentUserId?: string,
  ) {
    return this.playlistsService.listByUsername(username, query, currentUserId);
  }

  @Get(':username/followed-playlists')
  @UseGuards(OptionalJwtAuthGuard)
  listFollowed(
    @Param('username') username: string,
    @Query() query: PaginationDto,
    @OptionalUserId() currentUserId?: string,
  ) {
    return this.playlistsService.listFollowedBy(username, query, currentUserId);
  }
}
