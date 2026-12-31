import { createParamDecorator, ExecutionContext } from '@nestjs/common';

/** What `JwtStrategy.validate` leaves on the request. */
interface RequestWithUser {
  user?: { userId: string };
}

export const CurrentUserId = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): string => {
    const request = ctx.switchToHttp().getRequest<Required<RequestWithUser>>();
    return request.user.userId;
  },
);

/** Like CurrentUserId, but for routes guarded by OptionalJwtAuthGuard: undefined when the request is unauthenticated. */
export const OptionalUserId = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): string | undefined => {
    const request = ctx.switchToHttp().getRequest<RequestWithUser>();
    return request.user?.userId;
  },
);
