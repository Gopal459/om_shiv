export interface PermissionOption {
  key: string;
  label: string;
}

export interface ModulePermissionConfig {
  label: string;
  perms: PermissionOption[];
}

/**
 * Master permission matrix for every Admin Panel module.
 * Keys are stored in Role.permissions as { [moduleKey]: string[] }.
 */
export const MODULE_PERMISSION_SCHEMA: Record<string, ModulePermissionConfig> = {
  website_forms: {
    label: 'Website Forms (Callbacks, Problems & Inquiries)',
    perms: [
      { key: 'menu_callbacks', label: 'Menu: Request A Callback' },
      { key: 'menu_problems', label: 'Menu: Report A Problem' },
      { key: 'menu_inquiries', label: 'Menu: Inquiries' },
      { key: 'view', label: 'View Website Form Submissions' },
      { key: 'call_log', label: 'Action: Call / Log Connection' },
      { key: 'reschedule', label: 'Action: Reschedule Follow-Up' },
      { key: 'status_lock', label: 'Action: Status Lock / Reopen' },
      { key: 'transfer', label: 'Action: Transfer to Employee' },
      { key: 'convert', label: 'Action: Convert Callback / Problem to Lead' },
      { key: 'convert_inquiry', label: 'Action: Convert Inquiry to Lead' },
      { key: 'export', label: 'Action: Export Excel' },
    ],
  },
  leads: {
    label: 'Leads & Inquiries Management',
    perms: [
      { key: 'menu_buy', label: 'Menu: Buyer Leads' },
      { key: 'menu_rent', label: 'Menu: Rent Leads' },
      { key: 'menu_pg', label: 'Menu: PG Leads' },
      { key: 'view_all', label: 'View All Organization Leads' },
      { key: 'view_assigned', label: 'View Only Assigned Leads' },
      { key: 'create', label: 'Menu & Action: Create & Import New Leads' },
      { key: 'call_log', label: 'Action: Call / Log Telephonic Interactions' },
      { key: 'whatsapp', label: 'Action: Send WhatsApp Messages' },
      { key: 'follow_up', label: 'Action: Schedule Follow-ups' },
      { key: 'edit_stage', label: 'Action: Set Stage & Advance Pipeline' },
      { key: 'reassign', label: 'Action: Reassign Leads to Other Staff' },
      { key: 'link_property', label: 'Action: Match & Link Properties' },
      { key: 'convert_inquiries', label: 'Action: Convert Lead to Property / Opportunity' },
      { key: 'delete', label: 'Action: Soft Delete / Mark Lost' },
    ],
  },
  opportunities: {
    label: 'Opportunities & Pipeline',
    perms: [
      { key: 'menu_new', label: 'Menu: New Opportunity' },
      { key: 'menu_today', label: 'Menu: Today Opportunity' },
      { key: 'menu_open', label: 'Menu: Open Opportunity' },
      { key: 'menu_missing', label: 'Menu: Missing Opportunity' },
      { key: 'menu_in_progress', label: 'Menu: In-Progress' },
      { key: 'menu_closed', label: 'Menu: Closed' },
      { key: 'menu_all', label: 'Menu: All Opportunity' },
      { key: 'view_all', label: 'View All Organization Opportunities' },
      { key: 'view_assigned', label: 'View Only Assigned Opportunities' },
      { key: 'create', label: 'Menu & Action: Create New Opportunity' },
      { key: 'call_user', label: 'Action: Call User' },
      { key: 'reschedule', label: 'Action: Reschedule Follow-up' },
      { key: 'edit', label: 'Action: Status / Deal, Reopen & Edit Opportunity' },
      { key: 'transfer', label: 'Action: Transfer / Reassign Opportunity' },
      { key: 'export', label: 'Action: Export Opportunities Excel' },
      { key: 'delete', label: 'Action: Delete / Close Opportunity' },
    ],
  },
  properties: {
    label: 'Propira Inventory Engine & Listings',
    perms: [
      { key: 'menu_new_assign', label: 'Menu: New & Assign Inventory' },
      { key: 'menu_verify_live', label: 'Menu: Verify & Live Inventory' },
      { key: 'menu_verification_done', label: 'Menu: Verification Done' },
      { key: 'menu_expired', label: 'Menu: Expired Inventory' },
      { key: 'menu_deleted', label: 'Menu: Delete Inventory (Recycle Bin)' },
      { key: 'menu_sold', label: 'Menu: Sold Inventory' },
      { key: 'menu_request_live', label: 'Menu: Request Live Inventory' },
      { key: 'view_all', label: 'View All Property Inventory' },
      { key: 'post_listing', label: 'Menu & Action: Add Inventory / Edit Listing' },
      { key: 'verify', label: 'Action: Perform 7-Step Verification & Assign' },
      { key: 'approve_reject', label: 'Action: Approve / Make Live / Offline' },
      { key: 'recycle_bin', label: 'Action: Delete & Restore (Recycle Bin)' },
    ],
  },
  projects: {
    label: 'Projects & Project Leads CRM',
    perms: [
      { key: 'menu_all', label: 'Menu: All Projects' },
      { key: 'create', label: 'Menu & Action: Add & Edit Builder Projects' },
      { key: 'menu_enquiries', label: 'Menu: Project Enquiries' },
      { key: 'menu_leads', label: 'Menu: Project Leads CRM' },
      { key: 'view', label: 'View All Projects & Enquiries' },
      { key: 'delete', label: 'Action: Delete Projects' },
      { key: 'manage_leads', label: 'Action: Manage Project Enquiries & Leads CRM' },
    ],
  },
  staff: {
    label: 'Panel User (Staff Directory & Role CRUD)',
    perms: [
      { key: 'view_staff', label: 'Menu: Staff Directory' },
      { key: 'menu_roles', label: 'Menu: Roles' },
      { key: 'create_staff', label: 'Action: Add / Edit / Toggle Staff & Roles' },
      { key: 'edit_permissions', label: 'Menu & Action: Permissions Matrix' },
    ],
  },
  assignment_rules: {
    label: 'Lead Assign Rules (Employee & CP Routing)',
    perms: [
      { key: 'view', label: 'Menu: View Lead Assign Rules' },
      { key: 'create_edit', label: 'Action: Create & Edit Lead Assign Rules' },
      { key: 'transfer', label: 'Action: Transfer Rules (Full / Partial)' },
      { key: 'delete', label: 'Action: Delete Lead Assign Rules' },
    ],
  },
  blogs: {
    label: 'Blog & Market Insights',
    perms: [
      { key: 'view', label: 'Menu: All Articles' },
      { key: 'menu_insights', label: 'Menu: Market Insights' },
      { key: 'create', label: 'Action: Create & Edit Blog Articles' },
      { key: 'delete', label: 'Action: Delete Blog Articles' },
      { key: 'moderate_comments', label: 'Action: Moderate Comments & Categories/Tags' },
    ],
  },
  users: {
    label: 'Registered Users Directory',
    perms: [
      { key: 'menu_buyers', label: 'Menu: Registered Buyers' },
      { key: 'menu_owners', label: 'Menu: Property Owners & Sellers' },
      { key: 'view', label: 'View Registered Users' },
      { key: 'manage', label: 'Action: Manage Registered User Accounts' },
    ],
  },
  franchise: {
    label: 'Franchise & Channel Partners',
    perms: [
      { key: 'menu_partners', label: 'Menu: Channel Partners' },
      { key: 'menu_outlets', label: 'Menu: Franchise Outlets' },
      { key: 'menu_requests', label: 'Menu: Website Requests' },
      { key: 'view', label: 'View Franchise Records' },
      { key: 'manage', label: 'Action: Add / Edit / Approve Franchisees & Outlets' },
      { key: 'delete', label: 'Action: Delete Franchise Records' },
    ],
  },
  ai_agents: {
    label: 'AI Agents & HITL Approvals',
    perms: [
      { key: 'view', label: 'Menu: All Agents Control' },
      { key: 'manage', label: 'Action: Activate / Deactivate / Switch AI Modes' },
      { key: 'approvals', label: 'Menu & Action: HITL Approvals Queue' },
      { key: 'whatsapp_inbox', label: 'Menu & Action: WhatsApp Team Inbox & Messaging' },
    ],
  },
  information: {
    label: 'Information (Feedback, Testimonials & Facilities)',
    perms: [
      { key: 'menu_ad_banners', label: 'Menu: Ad Banners' },
      { key: 'menu_feedback', label: 'Menu: Feedback' },
      { key: 'menu_testimonials', label: 'Menu: Testimonials' },
      { key: 'menu_facilities', label: 'Menu: Property Facilities' },
      { key: 'view', label: 'View Information Modules' },
      { key: 'manage', label: 'Action: Add / Edit / Approve Testimonials & Facilities' },
      { key: 'delete', label: 'Action: Delete Feedback, Testimonials & Facilities' },
    ],
  },
  masters: {
    label: 'Dynamic Master Options & Pincodes',
    perms: [
      { key: 'view', label: 'Menu: Dynamic Property Masters' },
      { key: 'manage_options', label: 'Action: Add / Edit Dynamic Property Options' },
      { key: 'manage_pincodes', label: 'Action: Manage Pincode Serviceability' },
    ],
  },
  settings: {
    label: 'System Settings, Documents & Audit Ledger',
    perms: [
      { key: 'view_settings', label: 'Menu: System Settings' },
      { key: 'menu_documents', label: 'Menu: Documents' },
      { key: 'edit_settings', label: 'Action: Update System Settings & Manage Documents' },
      { key: 'view_audit', label: 'View Security Audit Logs' },
    ],
  },
};

export interface AuthUserLike {
  role?: string | null;
  permissions?: Record<string, string[]> | null;
}

export type RoleHomeRoute = 'PropertyVerification' | 'DashboardTab';

/**
 * Returns true if the given user has the SUPER_ADMIN role.
 */
export function isSuperAdmin(user?: AuthUserLike | null): boolean {
  return (user?.role || '').toUpperCase() === 'SUPER_ADMIN';
}

/**
 * Checks if the user has permission for a module (any permission if permKey omitted)
 * or a specific action permission within that module.
 */
export function hasPermission(
  user: AuthUserLike | null | undefined,
  moduleKey: string,
  permKey?: string
): boolean {
  if (!user) return false;
  if (isSuperAdmin(user)) return true;

  const modPerms = user.permissions?.[moduleKey];
  if (!Array.isArray(modPerms) || modPerms.length === 0) return false;

  if (!permKey) return true;
  return modPerms.includes(permKey);
}

/**
 * Returns true if the user satisfies at least one [moduleKey, permKey?] check.
 */
export function hasAnyPermission(
  user: AuthUserLike | null | undefined,
  checks: Array<[string, string?]>
): boolean {
  return checks.some(([mod, perm]) => hasPermission(user, mod, perm));
}

/**
 * Determines whether the user can access a top-level navigation item.
 */
export function canAccessNavItem(user: AuthUserLike | null | undefined, navId: string): boolean {
  if (isSuperAdmin(user)) return true;

  switch (navId) {
    case 'DASHBOARD':
      return true;
    case 'WEBSITE_FORMS':
      return hasPermission(user, 'website_forms');
    case 'LEADS':
      return hasPermission(user, 'leads');
    case 'OPPORTUNITIES':
      return hasPermission(user, 'opportunities');
    case 'PROPERTY':
      return hasPermission(user, 'properties');
    case 'PROJECTS':
      return hasPermission(user, 'projects');
    case 'STAFF':
      return hasPermission(user, 'staff') || hasPermission(user, 'assignment_rules');
    case 'BLOG':
      return hasPermission(user, 'blogs');
    case 'USERS':
      return hasPermission(user, 'users');
    case 'FRANCHISE':
      return hasPermission(user, 'franchise');
    case 'CP_PORTAL':
      return (user?.role || '').toUpperCase() === 'FRANCHISEE_AGENT';
    case 'AI_AGENTS':
      return hasPermission(user, 'ai_agents');
    case 'WHATSAPP_INBOX':
      return (
        hasPermission(user, 'ai_agents', 'whatsapp_inbox') ||
        hasPermission(user, 'ai_agents', 'view') ||
        hasPermission(user, 'leads', 'whatsapp')
      );
    case 'INFORMATION':
      return hasPermission(user, 'information');
    case 'SETTINGS':
      return hasPermission(user, 'settings') || hasPermission(user, 'masters');
    default:
      return false;
  }
}

/**
 * Checks whether the user can access a specific submenu using explicit `menu_*` keys,
 * falling back to legacy action keys when no `menu_*` keys are configured on the module.
 */
export function hasSubmenuAccess(
  user: AuthUserLike | null | undefined,
  moduleKey: string,
  menuKey: string,
  legacyFallbackKeys: string[] = []
): boolean {
  if (isSuperAdmin(user)) return true;
  const modPerms = user?.permissions?.[moduleKey];
  if (!Array.isArray(modPerms) || modPerms.length === 0) return false;

  if (modPerms.includes(menuKey)) return true;
  const hasExplicitMenus = modPerms.some((p) => p.startsWith('menu_'));
  if (hasExplicitMenus) return false;

  return legacyFallbackKeys.some((k) => modPerms.includes(k));
}

/**
 * Determines whether the user can access a specific submenu item under a top-level navId.
 */
export function canAccessSubItem(
  user: AuthUserLike | null | undefined,
  navId: string,
  subPath: string
): boolean {
  if (isSuperAdmin(user)) return true;
  if (!canAccessNavItem(user, navId)) return false;

  switch (navId) {
    case 'WEBSITE_FORMS':
      if (subPath.includes('tab=callbacks')) {
        return hasSubmenuAccess(user, 'website_forms', 'menu_callbacks', ['view', 'manage']);
      }
      if (subPath.includes('tab=problems')) {
        return hasSubmenuAccess(user, 'website_forms', 'menu_problems', ['view', 'manage']);
      }
      if (subPath.includes('tab=inquiries')) {
        return hasSubmenuAccess(user, 'website_forms', 'menu_inquiries', ['view', 'manage']);
      }
      return true;
    case 'LEADS':
      if (subPath.includes('type=buy')) {
        return hasSubmenuAccess(user, 'leads', 'menu_buy', ['view_all', 'view_assigned']);
      }
      if (subPath.includes('type=rent')) {
        return hasSubmenuAccess(user, 'leads', 'menu_rent', ['view_all', 'view_assigned']);
      }
      if (subPath.includes('type=pg')) {
        return hasSubmenuAccess(user, 'leads', 'menu_pg', ['view_all', 'view_assigned']);
      }
      if (subPath.includes('action=create') || subPath.includes('action=import')) {
        return hasPermission(user, 'leads', 'create');
      }
      return true;
    case 'OPPORTUNITIES':
      if (subPath.includes('tab=new')) {
        return hasSubmenuAccess(user, 'opportunities', 'menu_new', ['view_all', 'view_assigned']);
      }
      if (subPath.includes('tab=today')) {
        return hasSubmenuAccess(user, 'opportunities', 'menu_today', ['view_all', 'view_assigned']);
      }
      if (subPath.includes('tab=open')) {
        return hasSubmenuAccess(user, 'opportunities', 'menu_open', ['view_all', 'view_assigned']);
      }
      if (subPath.includes('tab=missing')) {
        return hasSubmenuAccess(user, 'opportunities', 'menu_missing', ['view_all', 'view_assigned']);
      }
      if (subPath.includes('tab=in_progress')) {
        return hasSubmenuAccess(user, 'opportunities', 'menu_in_progress', ['view_all', 'view_assigned']);
      }
      if (subPath.includes('tab=closed')) {
        return hasSubmenuAccess(user, 'opportunities', 'menu_closed', ['view_all', 'view_assigned']);
      }
      if (subPath.includes('tab=all')) {
        return hasSubmenuAccess(user, 'opportunities', 'menu_all', ['view_all', 'view_assigned']);
      }
      if (subPath.includes('action=create')) {
        return hasPermission(user, 'opportunities', 'create');
      }
      return true;
    case 'PROPERTY':
      if (subPath === '/properties/create') {
        return hasPermission(user, 'properties', 'post_listing');
      }
      if (subPath.includes('tab=new_assign')) {
        return hasSubmenuAccess(user, 'properties', 'menu_new_assign', ['view_all', 'post_listing']);
      }
      if (subPath.includes('tab=verify_live')) {
        return hasSubmenuAccess(user, 'properties', 'menu_verify_live', ['view_all', 'verify', 'approve_reject']);
      }
      if (subPath.includes('tab=verification_done')) {
        return hasSubmenuAccess(user, 'properties', 'menu_verification_done', ['view_all', 'verify']);
      }
      if (subPath.includes('tab=expired')) {
        return hasSubmenuAccess(user, 'properties', 'menu_expired', ['view_all']);
      }
      if (subPath.includes('tab=deleted')) {
        return hasSubmenuAccess(user, 'properties', 'menu_deleted', ['recycle_bin']);
      }
      if (subPath.includes('tab=sold')) {
        return hasSubmenuAccess(user, 'properties', 'menu_sold', ['view_all']);
      }
      if (subPath.includes('tab=request_live')) {
        return hasSubmenuAccess(user, 'properties', 'menu_request_live', ['view_all', 'approve_reject']);
      }
      return true;
    case 'PROJECTS':
      if (subPath === '/projects/new') {
        return hasPermission(user, 'projects', 'create');
      }
      if (subPath === '/projects/enquiries') {
        return hasSubmenuAccess(user, 'projects', 'menu_enquiries', ['manage_leads', 'view']);
      }
      if (subPath === '/projects/leads') {
        return hasSubmenuAccess(user, 'projects', 'menu_leads', ['manage_leads', 'view']);
      }
      if (subPath === '/projects') {
        return hasSubmenuAccess(user, 'projects', 'menu_all', ['view', 'create']);
      }
      return true;
    case 'STAFF':
      if (subPath.includes('tab=rules')) {
        return (
          hasPermission(user, 'assignment_rules') ||
          hasPermission(user, 'settings', 'view_settings') ||
          hasPermission(user, 'settings', 'edit_settings')
        );
      }
      if (subPath.includes('tab=permissions')) {
        return hasPermission(user, 'staff', 'edit_permissions');
      }
      if (subPath.includes('tab=roles')) {
        return hasSubmenuAccess(user, 'staff', 'menu_roles', ['view_staff', 'create_staff']);
      }
      if (subPath.includes('tab=roster')) {
        return hasPermission(user, 'staff', 'view_staff') || hasPermission(user, 'staff', 'create_staff');
      }
      return true;
    case 'BLOG':
      if (subPath.includes('cat=reports')) {
        return hasSubmenuAccess(user, 'blogs', 'menu_insights', ['view', 'create']);
      }
      return hasPermission(user, 'blogs', 'view') || hasPermission(user, 'blogs', 'create');
    case 'USERS':
      if (subPath.includes('type=buyers')) {
        return hasSubmenuAccess(user, 'users', 'menu_buyers', ['view', 'manage']);
      }
      if (subPath.includes('type=owners')) {
        return hasSubmenuAccess(user, 'users', 'menu_owners', ['view', 'manage']);
      }
      return true;
    case 'FRANCHISE':
      if (subPath.includes('type=partners')) {
        return hasSubmenuAccess(user, 'franchise', 'menu_partners', ['view', 'manage']);
      }
      if (subPath.includes('type=outlets')) {
        return hasSubmenuAccess(user, 'franchise', 'menu_outlets', ['view', 'manage']);
      }
      if (subPath.includes('type=requests')) {
        return hasSubmenuAccess(user, 'franchise', 'menu_requests', ['view', 'manage']);
      }
      return true;
    case 'AI_AGENTS':
      if (subPath === '/ai-approvals') {
        return hasPermission(user, 'ai_agents', 'approvals');
      }
      return hasAnyPermission(user, [['ai_agents', 'view'], ['ai_agents', 'manage']]);
    case 'INFORMATION':
      if (subPath === '/ad-banners') {
        return hasSubmenuAccess(user, 'information', 'menu_ad_banners', ['view', 'manage']);
      }
      if (subPath === '/feedback') {
        return hasSubmenuAccess(user, 'information', 'menu_feedback', ['view', 'manage']);
      }
      if (subPath === '/testimonials') {
        return hasSubmenuAccess(user, 'information', 'menu_testimonials', ['view', 'manage']);
      }
      if (subPath === '/facilities') {
        return hasSubmenuAccess(user, 'information', 'menu_facilities', ['view', 'manage']);
      }
      return true;
    case 'SETTINGS':
      if (subPath === '/masters') {
        return hasPermission(user, 'masters');
      }
      if (subPath === '/documents') {
        return hasSubmenuAccess(user, 'settings', 'menu_documents', ['view_settings', 'edit_settings']);
      }
      return hasAnyPermission(user, [
        ['settings', 'view_settings'],
        ['settings', 'edit_settings'],
        ['settings', 'view_audit'],
      ]);
    default:
      return true;
  }
}

/**
 * Checks whether the user can access a given route path.
 */
export function canAccessRoute(user: AuthUserLike | null | undefined, pathname: string): boolean {
  if (isSuperAdmin(user)) return true;
  if (pathname === '/' || pathname === '/dashboard' || pathname === '/login') return true;

  if (pathname.startsWith('/website-forms')) return hasPermission(user, 'website_forms');
  if (pathname.startsWith('/leads')) return hasPermission(user, 'leads');
  if (pathname.startsWith('/opportunities')) return hasPermission(user, 'opportunities');
  if (pathname === '/properties/create') return hasPermission(user, 'properties', 'post_listing');
  if (/^\/properties\/\d+\/edit/.test(pathname)) {
    return hasPermission(user, 'properties', 'post_listing') || hasPermission(user, 'properties', 'verify');
  }
  if (pathname.startsWith('/properties')) return hasPermission(user, 'properties');
  if (pathname.startsWith('/verifications')) return hasPermission(user, 'properties', 'verify');
  if (pathname.startsWith('/recycle-bin')) return hasPermission(user, 'properties', 'recycle_bin');
  if (pathname === '/projects/new' || /^\/projects\/\d+\/edit/.test(pathname)) {
    return hasPermission(user, 'projects', 'create');
  }
  if (pathname.startsWith('/projects')) return hasPermission(user, 'projects');
  if (pathname.startsWith('/staff')) return hasPermission(user, 'staff') || hasPermission(user, 'assignment_rules');
  if (pathname.startsWith('/blogs')) return hasPermission(user, 'blogs');
  if (pathname.startsWith('/users')) return hasPermission(user, 'users');
  if (pathname.startsWith('/franchise')) return hasPermission(user, 'franchise');
  if (pathname.startsWith('/cp-portal')) return (user?.role || '').toUpperCase() === 'FRANCHISEE_AGENT';
  if (pathname.startsWith('/ai-approvals')) return hasPermission(user, 'ai_agents', 'approvals');
  if (pathname.startsWith('/whatsapp-inbox')) {
    return (
      hasPermission(user, 'ai_agents', 'whatsapp_inbox') ||
      hasPermission(user, 'ai_agents', 'view') ||
      hasPermission(user, 'leads', 'whatsapp')
    );
  }
  if (pathname.startsWith('/ai-agents')) return hasPermission(user, 'ai_agents');
  if (
    pathname.startsWith('/ad-banners') ||
    pathname.startsWith('/feedback') ||
    pathname.startsWith('/testimonials') ||
    pathname.startsWith('/facilities')
  ) {
    return hasPermission(user, 'information');
  }
  if (pathname.startsWith('/masters')) return hasPermission(user, 'masters');
  if (pathname.startsWith('/documents')) {
    return hasAnyPermission(user, [['settings', 'view_settings'], ['settings', 'edit_settings']]);
  }
  if (pathname.startsWith('/settings')) return hasPermission(user, 'settings');
  if (pathname.startsWith('/homepage') || pathname.startsWith('/pages')) return hasPermission(user, 'settings');

  return false;
}

/**
 * Returns the default initial mobile route name for the authenticated user's role.
 */
export function getHomeRouteForRole(user: AuthUserLike | null | undefined): RoleHomeRoute {
  const role = (user?.role || '').toUpperCase();
  if (role === 'VERIFICATION_OFFICER') {
    return 'PropertyVerification';
  }
  if (role === 'FRANCHISEE_AGENT') {
    // Phase 1 fallback to DashboardTab until Phase 2 CPPortal screen is introduced.
    return 'DashboardTab';
  }
  return 'DashboardTab';
}
