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
import { ChannelSourceService } from './channel-source.service';
import { ChannelSyncService } from './channel-sync.service';
import { ChannelsService } from './channels.service';
import { CreateChannelDto } from './dto/create-channel.dto';
import { LinkSourceDto } from './dto/link-source.dto';
import { UpdateChannelDto } from './dto/update-channel.dto';

function coverInterceptor() {
  return FileInterceptor('cover', {
    storage: r2StorageFor('covers'),
    fileFilter: fileFilterFor(IMAGE_MIME_TYPES),
    limits: { fileSize: COVER_MAX_BYTES },
  });
}

@Controller('channels')
export class ChannelsController {
  constructor(
    private readonly channels: ChannelsService,
    private readonly sources: ChannelSourceService,
    private readonly sync: ChannelSyncService,
    private readonly feeds: FeedsService,
  ) {}

  @Get('me')
  @UseGuards(JwtAuthGuard)
  listMine(@CurrentUserId() userId: string) {
    return this.channels.listMine(userId);
  }

  /** Préfixée comme pour les mix : sans cela, une chaîne intitulée « Mixes » ou
   *  « RSS » aurait l'adresse d'une des routes ci-dessous. */
  @Get('by-slug/:username/:slug')
  @UseGuards(OptionalJwtAuthGuard)
  async findBySlug(
    @Param('username') username: string,
    @Param('slug') slug: string,
    @OptionalUserId() currentUserId?: string,
  ) {
    const channel = await this.channels.findBySlug(
      username,
      slug,
      currentUserId,
    );
    // Détaché : la page n'attend pas la source. Ne lève jamais.
    void this.sync.refreshChannel(channel.id);
    return channel;
  }

  @Get(':id/mixes')
  @UseGuards(OptionalJwtAuthGuard)
  listMixes(
    @Param('id') id: string,
    @Query() query: PaginationDto,
    @OptionalUserId() currentUserId?: string,
  ) {
    return this.channels.listMixes(id, query, currentUserId);
  }

  @Get(':id/rss')
  async rss(
    @Param('id') id: string,
    @Req() request: Request,
    @Res() response: Response,
    @Headers('if-none-match') ifNoneMatch?: string,
  ) {
    await serveFeed(request, response, ifNoneMatch, (context) =>
      this.feeds.channelFeed(id, context),
    );
    void this.sync.refreshChannel(id);
  }

  @Post()
  @UseGuards(JwtAuthGuard)
  @UseInterceptors(coverInterceptor())
  create(
    @CurrentUserId() userId: string,
    @Body() dto: CreateChannelDto,
    @UploadedFile() cover?: R2File,
  ) {
    return this.channels.create(userId, dto, cover?.key);
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard)
  @UseInterceptors(coverInterceptor())
  update(
    @Param('id') id: string,
    @CurrentUserId() userId: string,
    @Body() dto: UpdateChannelDto,
    @UploadedFile() cover?: R2File,
  ) {
    return this.channels.update(id, userId, dto, cover?.key);
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id') id: string, @CurrentUserId() userId: string) {
    return this.channels.remove(id, userId);
  }

  @Post(':id/follow')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  follow(@Param('id') id: string, @CurrentUserId() userId: string) {
    return this.channels.follow(id, userId);
  }

  @Delete(':id/follow')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  unfollow(@Param('id') id: string, @CurrentUserId() userId: string) {
    return this.channels.unfollow(id, userId);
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

/** Les listes de chaînes d'un compte. Ici et non dans `UsersController` : toutes
 *  les routes des chaînes tiennent dans ce module. */
@Controller('users')
export class UserChannelsController {
  constructor(private readonly channels: ChannelsService) {}

  @Get(':username/channels')
  @UseGuards(OptionalJwtAuthGuard)
  listByUser(
    @Param('username') username: string,
    @Query() query: PaginationDto,
    @OptionalUserId() currentUserId?: string,
  ) {
    return this.channels.listByUsername(username, query, currentUserId);
  }

  @Get(':username/followed-channels')
  @UseGuards(OptionalJwtAuthGuard)
  listFollowed(
    @Param('username') username: string,
    @Query() query: PaginationDto,
    @OptionalUserId() currentUserId?: string,
  ) {
    return this.channels.listFollowedBy(username, query, currentUserId);
  }
}
