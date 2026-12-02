import type { Request, Response, CookieOptions } from 'express';
import { AppError, unauthorized } from '../../../shared/errors.js';
import type { AuthService, AuthResult } from '../services/auth.service.js';
import type { Principal } from '../types/auth.js';
import { emptyDto, loginDto, portalRoleDto, refreshDto, switchRoleDto } from '../dto/auth.dto.js';

export const refreshCookie = 'nexus_refresh';

export type PublicUserResponse = Principal;

export function formatUserResponse(user: Principal): PublicUserResponse {
  return user;
}

export function bearer(req: Request) {
  const value = req.headers.authorization;
  if (!value?.startsWith('Bearer ') || value.length > 4096) throw unauthorized();
  return value.slice(7);
}

export function meta(req: Request, res: Response) {
  return {
    ip: (req.ip ?? '').slice(0, 45),
    userAgent: (req.get('user-agent') ?? '').slice(0, 500),
    traceId: String(res.locals.traceId),
  };
}

export class AuthController {
  cookie: CookieOptions;
  constructor(private service: AuthService, secure: boolean) {
    this.cookie = { httpOnly: true, secure, sameSite: 'strict', path: '/api/v1/auth' };
  }

  private send(res: Response, result: AuthResult) {
    const { refreshToken, user, ...rest } = result;
    res.cookie(refreshCookie, refreshToken, {
      ...this.cookie,
      expires: new Date(result.sessionExpiresAt),
    });
    res.json({
      ...rest,
      user: formatUserResponse(user),
    });
  }

  login = async (req: Request, res: Response) => {
    const input = loginDto.parse(req.body);
    this.send(res, await this.service.login(input.username, input.password, meta(req, res)));
  };

  refresh = async (req: Request, res: Response) => {
    const { activityAgeMs } = refreshDto.parse(req.body ?? {});
    const token: unknown = req.cookies?.[refreshCookie];
    if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token)) throw unauthorized();
    try {
      this.send(res, await this.service.refresh(token, meta(req, res), activityAgeMs));
    } catch (error) {
      if (error instanceof AppError && error.status === 401) {
        res.clearCookie(refreshCookie, this.cookie);
      }
      throw error;
    }
  };

  me = async (req: Request, res: Response) => {
    const identity = await this.service.authenticate(bearer(req));
    if (!identity.user.permissions.includes('PROFILE.VIEW')) {
      throw new AppError(403, 'PERMISSION_DENIED', 'Bạn chưa được cấp quyền xem hồ sơ.');
    }
    res.json({
      user: formatUserResponse(identity.user),
      sessionExpiresAt: identity.sessionExpiresAt,
    });
  };

  logout = async (req: Request, res: Response) => {
    emptyDto.parse(req.body ?? {});
    await this.service.logout(bearer(req), meta(req, res));
    res.clearCookie(refreshCookie, this.cookie).status(204).end();
  };

  portal = async (req: Request, res: Response) => {
    const role = portalRoleDto.parse(req.params.role);
    const { user } = await this.service.authenticate(bearer(req));
    if (!user.availableRoles.includes(role)) {
      throw new AppError(403, 'ROLE_DENIED', 'Bạn không có quyền truy cập trang này.');
    }
    res.json({
      role,
      user: formatUserResponse(user),
      dataStatus: 'NOT_CONNECTED',
    });
  };

  switchRole = async (req: Request, res: Response) => {
    const input = switchRoleDto.parse(req.body);
    const result = await this.service.switchRole(bearer(req), input.roleCode, meta(req, res));
    res.json({
      user: formatUserResponse(result.user),
      sessionExpiresAt: result.sessionExpiresAt,
    });
  };
}
