import type { Request, Response } from 'express';
import { mediaBasesFor } from '../common/media-bases';
import { buildRssFeed } from './feed.builder';
import { siteBaseUrl, type FeedContext } from './feed.context';
import { sendFeed } from './feed.response';
import type { FeedChannel } from './feed.types';

/** Résout un périmètre et le sert en RSS. */
export async function serveFeed(
  request: Request,
  response: Response,
  ifNoneMatch: string | undefined,
  resolve: (context: FeedContext) => Promise<FeedChannel>,
): Promise<void> {
  const bases = mediaBasesFor(request);
  const context: FeedContext = {
    bases,
    site: siteBaseUrl(),
    // L'URL demandée, sans sa chaîne de requête : c'est celle à laquelle un
    // client revient, et RSS veut la republier en `atom:link rel="self"`.
    selfUrl: `${bases.api}${request.originalUrl.split('?')[0]}`,
  };

  sendFeed(response, ifNoneMatch, buildRssFeed(await resolve(context)));
}
