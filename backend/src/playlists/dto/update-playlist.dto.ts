import { z } from 'zod';
import { zodDto } from '../../common/zod-dto';
import { PLAYLIST_ORDERS } from '../playlist-public';

export class UpdatePlaylistDto extends zodDto(
  z.strictObject({
    title: z.string().trim().min(1).max(120).optional(),
    description: z.string().max(2000).optional(),
    order: z.enum(PLAYLIST_ORDERS).optional(),
  }),
) {}
