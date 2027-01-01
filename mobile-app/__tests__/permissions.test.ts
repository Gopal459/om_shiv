import { describe, it, expect } from 'bun:test';
import {
  MODULE_PERMISSION_SCHEMA,
  isSuperAdmin,
  hasPermission,
  hasAnyPermission,
  canAccessNavItem,
  hasSubmenuAccess,
  canAccessSubItem,
  canAccessRoute,
  getHomeRouteForRole,
} from '../src/utils/permissions';
import type { AdminUser } from '../src/types/auth';

const makeUser = (overrides: Partial<AdminUser> = {}): AdminUser => ({
  employee_id: 'EMP-001',
  name: 'Test User',
  mobile: '9999999999',
  role: 'SALES_EXECUTIVE',
  permissions: {},
  ...overrides,
});

describe('permissions engine (mobile-app)', () => {
  it('exports MODULE_PERMISSION_SCHEMA with expected modules', () => {
    expect(MODULE_PERMISSION_SCHEMA.leads).toBeDefined();
    expect(MODULE_PERMISSION_SCHEMA.properties).toBeDefined();
    expect(MODULE_PERMISSION_SCHEMA.opportunities).toBeDefined();
    expect(MODULE_PERMISSION_SCHEMA.staff).toBeDefined();
  });

  describe('isSuperAdmin', () => {
    it('returns true for SUPER_ADMIN (case-insensitive)', () => {
      expect(isSuperAdmin(makeUser({ role: 'SUPER_ADMIN', permissions: null }))).toBe(true);
      expect(isSuperAdmin({ role: 'super_admin', permissions: {} })).toBe(true);
    });

    it('returns false for non-super-admin or null/undefined users', () => {
      expect(isSuperAdmin(null)).toBe(false);
      expect(isSuperAdmin(undefined)).toBe(false);
      expect(isSuperAdmin({})).toBe(false);
      expect(isSuperAdmin(makeUser({ role: null }))).toBe(false);
      expect(isSuperAdmin(makeUser({ role: 'VERIFICATION_OFFICER' }))).toBe(false);
    });
  });

  describe('hasPermission', () => {
    it('allows SUPER_ADMIN to bypass all permission checks even with null/empty permissions', () => {
      const superAdmin = makeUser({ role: 'SUPER_ADMIN', permissions: null });
      expect(hasPermission(superAdmin, 'leads')).toBe(true);
      expect(hasPermission(superAdmin, 'leads', 'delete')).toBe(true);
      expect(hasPermission(superAdmin, 'non_existent_module', 'anything')).toBe(true);
    });

    it('safely returns false for null/undefined user or null/{} permissions', () => {
      expect(hasPermission(null, 'leads')).toBe(false);
      expect(hasPermission(undefined, 'leads', 'view_all')).toBe(false);
      expect(hasPermission(makeUser({ permissions: null }), 'leads')).toBe(false);
      expect(hasPermission(makeUser({ permissions: {} }), 'leads')).toBe(false);
      expect(hasPermission(makeUser({ permissions: { leads: [] } }), 'leads')).toBe(false);
    });

    it('checks module and granular action permissions accurately', () => {
      const agent = makeUser({
        role: 'SALES_EXECUTIVE',
        permissions: {
          leads: ['view_assigned', 'call_log'],
        },
      });

      expect(hasPermission(agent, 'leads')).toBe(true);
      expect(hasPermission(agent, 'leads', 'view_assigned')).toBe(true);
      expect(hasPermission(agent, 'leads', 'call_log')).toBe(true);
      expect(hasPermission(agent, 'leads', 'view_all')).toBe(false);
      expect(hasPermission(agent, 'leads', 'delete')).toBe(false);
      expect(hasPermission(agent, 'properties')).toBe(false);
      expect(hasPermission(agent, 'properties', 'verify')).toBe(false);
    });
  });

  describe('hasAnyPermission', () => {
    it('returns true if at least one [module, perm] check passes', () => {
      const agent = makeUser({
        permissions: {
          leads: ['view_assigned', 'whatsapp'],
        },
      });

      expect(
        hasAnyPermission(agent, [
          ['ai_agents', 'whatsapp_inbox'],
          ['leads', 'whatsapp'],
        ])
      ).toBe(true);

      expect(
        hasAnyPermission(agent, [
          ['properties', 'verify'],
          ['leads', 'delete'],
        ])
      ).toBe(false);
    });
  });

  describe('canAccessNavItem', () => {
    it('grants SUPER_ADMIN access to all nav items', () => {
      const superAdmin = makeUser({ role: 'SUPER_ADMIN', permissions: null });
      expect(canAccessNavItem(superAdmin, 'LEADS')).toBe(true);
      expect(canAccessNavItem(superAdmin, 'CP_PORTAL')).toBe(true);
      expect(canAccessNavItem(superAdmin, 'UNKNOWN')).toBe(true);
    });

    it('enforces module and role rules for standard users', () => {
      const leadAgent = makeUser({
        role: 'SALES_EXECUTIVE',
        permissions: {
          leads: ['view_assigned', 'whatsapp'],
          assignment_rules: ['view'],
          masters: ['view'],
        },
      });

      expect(canAccessNavItem(leadAgent, 'DASHBOARD')).toBe(true);
      expect(canAccessNavItem(leadAgent, 'LEADS')).toBe(true);
      expect(canAccessNavItem(leadAgent, 'WHATSAPP_INBOX')).toBe(true);
      expect(canAccessNavItem(leadAgent, 'STAFF')).toBe(true);
      expect(canAccessNavItem(leadAgent, 'SETTINGS')).toBe(true);
      expect(canAccessNavItem(leadAgent, 'OPPORTUNITIES')).toBe(false);
      expect(canAccessNavItem(leadAgent, 'PROPERTY')).toBe(false);
      expect(canAccessNavItem(leadAgent, 'CP_PORTAL')).toBe(false);
      expect(canAccessNavItem(leadAgent, 'UNKNOWN_NAV')).toBe(false);
    });

    it('grants CP_PORTAL only to FRANCHISEE_AGENT (or SUPER_ADMIN)', () => {
      const cpUser = makeUser({ role: 'FRANCHISEE_AGENT', permissions: {} });
      expect(canAccessNavItem(cpUser, 'CP_PORTAL')).toBe(true);
      expect(canAccessNavItem(cpUser, 'LEADS')).toBe(false);
    });
  });

  describe('hasSubmenuAccess & canAccessSubItem', () => {
    it('uses legacy fallback keys when no explicit menu_ keys exist', () => {
      const legacyLeadUser = makeUser({
        permissions: {
          leads: ['view_assigned', 'call_log'],
        },
      });

      expect(hasSubmenuAccess(legacyLeadUser, 'leads', 'menu_buy', ['view_all', 'view_assigned'])).toBe(true);
      expect(canAccessSubItem(legacyLeadUser, 'LEADS', '/leads?type=buy')).toBe(true);
      expect(canAccessSubItem(legacyLeadUser, 'LEADS', '/leads?action=create')).toBe(false);
    });

    it('restricts to explicit menu_ keys once any menu_ key is present', () => {
      const explicitMenuUser = makeUser({
        permissions: {
          leads: ['view_all', 'menu_buy'],
        },
      });

      expect(canAccessSubItem(explicitMenuUser, 'LEADS', '/leads?type=buy')).toBe(true);
      expect(canAccessSubItem(explicitMenuUser, 'LEADS', '/leads?type=rent')).toBe(false);
    });

    it('checks property sub-items and routes accurately', () => {
      const verifier = makeUser({
        role: 'VERIFICATION_OFFICER',
        permissions: {
          properties: ['view_all', 'verify'],
        },
      });

      expect(canAccessSubItem(verifier, 'PROPERTY', '/properties?tab=verify_live')).toBe(true);
      expect(canAccessSubItem(verifier, 'PROPERTY', '/properties/create')).toBe(false);
      expect(canAccessRoute(verifier, '/verifications')).toBe(true);
      expect(canAccessRoute(verifier, '/properties/12/edit')).toBe(true);
      expect(canAccessRoute(verifier, '/properties/create')).toBe(false);
    });
  });

  describe('getHomeRouteForRole', () => {
    it('returns PropertyVerification for VERIFICATION_OFFICER', () => {
      expect(getHomeRouteForRole(makeUser({ role: 'VERIFICATION_OFFICER' }))).toBe('PropertyVerification');
      expect(getHomeRouteForRole({ role: 'verification_officer' })).toBe('PropertyVerification');
    });

    it('returns CPPortal for FRANCHISEE_AGENT', () => {
      expect(getHomeRouteForRole(makeUser({ role: 'FRANCHISEE_AGENT' }))).toBe('CPPortal');
      expect(getHomeRouteForRole({ role: 'franchisee_agent' })).toBe('CPPortal');
    });

    it('returns DashboardTab for SUPER_ADMIN, standard roles, and null/undefined', () => {
      expect(getHomeRouteForRole(makeUser({ role: 'SUPER_ADMIN' }))).toBe('DashboardTab');
      expect(getHomeRouteForRole(makeUser({ role: 'SALES_MANAGER' }))).toBe('DashboardTab');
      expect(getHomeRouteForRole(null)).toBe('DashboardTab');
      expect(getHomeRouteForRole(undefined)).toBe('DashboardTab');
      expect(getHomeRouteForRole({ role: null })).toBe('DashboardTab');
    });
  });
});
