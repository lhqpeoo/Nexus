import { describe, expect, it, vi } from 'vitest';
import type { Request, Response } from 'express';
import { AdminController } from '../src/modules/admin/admin-controller.js';
import type { AdminService } from '../src/modules/admin/admin-service.js';
import {
  adminRoleCodeParamDto,
  assignAdminUserRolesDto,
  createAdminRoleDto,
  updateAdminRoleDto,
  updateAdminUserDto,
} from '../src/modules/admin/admin-dto.js';
import type { AuthService } from '../src/modules/user/services/auth.service.js';

function controllerFor(user: { id: string; roles: string[]; permissions: string[] }) {
  const service = { listRoles: vi.fn().mockResolvedValue([]) };
  const auth = { authenticate: vi.fn().mockResolvedValue({ user }) };
  return {
    controller: new AdminController(
      auth as unknown as AuthService,
      service as unknown as AdminService,
    ),
    service,
  };
}

function requestAndResponse() {
  return {
    req: {
      headers: { authorization: 'Bearer test-token' },
      query: {},
      params: {},
    } as unknown as Request,
    res: { json: vi.fn() } as unknown as Response,
  };
}

describe('admin role management DTOs', () => {
  it('creates a role with no permissions by default', () => {
    const parsed = createAdminRoleDto.parse({
      roleCode: '  catalog_editor ',
      roleName: 'Catalog Editor',
      description: '',
    });

    expect(parsed).toEqual({
      roleCode: 'CATALOG_EDITOR',
      roleName: 'Catalog Editor',
      description: '',
      permissionCodes: [],
    });
  });

  it('normalizes role and permission codes and rejects duplicate permissions', () => {
    const parsed = updateAdminRoleDto.parse({
      roleName: 'Catalog Editor',
      description: 'Manage catalog content',
      permissionCodes: ['product.view', 'product.update'],
    });
    expect(parsed.permissionCodes).toEqual(['PRODUCT.VIEW', 'PRODUCT.UPDATE']);

    expect(() =>
      updateAdminRoleDto.parse({
        roleName: 'Catalog Editor',
        description: '',
        permissionCodes: ['product.view', 'PRODUCT.VIEW'],
      }),
    ).toThrow();
  });

  it('normalizes assigned role codes and rejects empty or duplicated assignments', () => {
    expect(assignAdminUserRolesDto.parse({ roleCodes: ['buyer', 'seller'] }).roleCodes).toEqual([
      'BUYER',
      'SELLER',
    ]);
    expect(() => assignAdminUserRolesDto.parse({ roleCodes: [] })).toThrow();
    expect(() =>
      assignAdminUserRolesDto.parse({ roleCodes: ['buyer', 'BUYER'] }),
    ).toThrow();
  });

  it('accepts normalized role path parameters', () => {
    expect(adminRoleCodeParamDto.parse({ roleCode: 'support_staff' }).roleCode).toBe(
      'SUPPORT_STAFF',
    );
  });

  it('does not allow profile updates to replace the user role set', () => {
    const parsed = updateAdminUserDto.parse({
      fullName: 'Test User',
      email: 'test@example.com',
      status: 'ACTIVE',
      roleCode: 'SELLER',
    });

    expect(parsed).not.toHaveProperty('roleCode');
  });

  it('enforces ROLE.LIST in the backend for role listing', async () => {
    const { controller, service } = controllerFor({
      id: 'admin-1',
      roles: ['ADMIN'],
      permissions: [],
    });
    const { req, res } = requestAndResponse();

    await expect(controller.listRoles(req, res)).rejects.toMatchObject({ status: 403 });
    expect(service.listRoles).not.toHaveBeenCalled();
  });

  it('allows SUPPORT role listing only when ROLE.LIST is granted', async () => {
    const { controller, service } = controllerFor({
      id: 'support-1',
      roles: ['SUPPORT'],
      permissions: ['ROLE.LIST'],
    });
    const { req, res } = requestAndResponse();

    await controller.listRoles(req, res);
    expect(service.listRoles).toHaveBeenCalledOnce();
    expect(res.json).toHaveBeenCalledWith({ items: [] });
  });

  it('does not allow SUPPORT to assign roles even with USER.UPDATE permission', async () => {
    const { controller, service } = controllerFor({
      id: 'support-1',
      roles: ['SUPPORT'],
      permissions: ['USER.UPDATE'],
    });
    const { req, res } = requestAndResponse();

    await expect(controller.assignUserRoles(req, res)).rejects.toMatchObject({ status: 403 });
  });
});
