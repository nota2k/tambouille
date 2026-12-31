import { z } from 'zod';
import { zodDto } from '../../common/zod-dto';
import { PLAYLIST_ORDERS } from '../playlist-public';

/** La pochette voyage à côté, en fichier, quand le corps est en multipart. */
export class CreatePlaylistDto extends zodDto(
  z.strictObject({
    title: z.string().trim().min(1).max(120),
    description: z.string().max(2000).optional(),
    order: z.enum(PLAYLIST_ORDERS).optional(),
  }),
) {}
