import {
  Controller,
  Get,
  Headers,
  Param,
  ParseIntPipe,
  Req,
  Res,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { FeedsService } from './feeds.service';
import { serveFeed } from './serve-feed';

@Controller()
export class FeedsController {
  constructor(private readonly feedsService: FeedsService) {}

  @Get('rss')
  site(
    @Req() request: Request,
    @Res() response: Response,
    @Headers('if-none-match') ifNoneMatch?: string,
  ) {
    return serveFeed(request, response, ifNoneMatch, (context) =>
      this.feedsService.site(context),
    );
  }

  @Get('users/:username/rss')
  user(
    @Param('username') username: string,
    @Req() request: Request,
    @Res() response: Response,
    @Headers('if-none-match') ifNoneMatch?: string,
  ) {
    return serveFeed(request, response, ifNoneMatch, (context) =>
      this.feedsService.user(username, context),
    );
  }

  @Get('playlists/:id/rss')
  playlist(
    @Param('id') id: string,
    @Req() request: Request,
    @Res() response: Response,
    @Headers('if-none-match') ifNoneMatch?: string,
  ) {
    return serveFeed(request, response, ifNoneMatch, (context) =>
      this.feedsService.playlist(id, context),
    );
  }

  @Get('fournees/:numero/rss')
  fournee(
    @Param('numero', ParseIntPipe) numero: number,
    @Req() request: Request,
    @Res() response: Response,
    @Headers('if-none-match') ifNoneMatch?: string,
  ) {
    return serveFeed(request, response, ifNoneMatch, (context) =>
      this.feedsService.fournee(numero, context),
    );
  }
}
