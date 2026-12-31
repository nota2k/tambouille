import { z } from 'zod';
import { entier, zodDto } from '../../common/zod-dto';

export class CreateCommentDto extends zodDto(
  z.strictObject({
    body: z.string().min(1).max(1000),
    /** Required for a top-level comment; ignored for a reply. */
    timecodeSec: entier(0).optional(),
    /** Present only when posting a reply. Must reference a top-level comment on the same mix. */
    parentId: z.string().optional(),
  }),
) {}
