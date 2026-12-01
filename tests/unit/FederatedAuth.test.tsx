import { render, screen, fireEvent } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../../src/App.tsx';
import {
  getStoredSessionUser,
  hasKitchenModuleAccess,
  hasPermission,
  hasWaiterModuleAccess,
  isAdminUser,
  normalizeShellRole,
  resolveInitialShellView,
  resolveUserRole,
  UserRole,
  type ShellUser,
} from '../../src/shared/types/auth.ts';
import { getStoredSessionToken } from '../../src/shared/api/client.ts';

// Mock child apps to test App orchestration with federated props
vi.mock('../../src/KdsApp.tsx', () => ({
  default: ({ userRole }: { userRole?: UserRole }) => (
    <div data-testid="mock-kds-app" data-user-role={userRole}>
      KdsApp Screen (Role: {userRole ?? 'none'})
    </div>
  ),
}));

vi.mock('../../src/OrderTicketWidget.tsx', () => ({
  default: ({ userId }: { userId?: string }) => (
    <div data-testid="mock-order-ticket-widget" data-user-id={userId}>
      OrderTicketWidget Screen (User: {userId ?? 'none'})
    </div>
  ),
}));

vi.mock('../../src/ReadyOrdersAlert.tsx', () => ({
  ReadyOrdersAlert: () => <div data-testid="mock-ready-orders-alert">ReadyOrdersAlert</div>,
}));

describe('Federated Auth Contract and Orchestration', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute('data-theme');
  });

  describe('Role Normalization and Priority Resolution', () => {
    it('normalizes role aliases from Auth-Backend correctly', () => {
      expect(normalizeShellRole('MESERO')).toBe(UserRole.WAITER);
      expect(normalizeShellRole('waiter')).toBe(UserRole.WAITER);
      expect(normalizeShellRole('COCINERO')).toBe(UserRole.KITCHEN);
      expect(normalizeShellRole('kitchen')).toBe(UserRole.KITCHEN);
      expect(normalizeShellRole('CHEF_MASTER')).toBe(UserRole.CHEF);
      expect(normalizeShellRole('chef')).toBe(UserRole.CHEF);
      expect(normalizeShellRole('ADMINISTRADOR')).toBe(UserRole.ADMIN);
      expect(normalizeShellRole('admin')).toBe(UserRole.ADMIN);
      expect(normalizeShellRole('UNKNOWN')).toBeUndefined();
      expect(normalizeShellRole(undefined)).toBeUndefined();
    });

    it('resolves primary UserRole by priority (ADMIN > CHEF > KITCHEN > WAITER)', () => {
      expect(resolveUserRole(null)).toBeUndefined();

      // ADMIN / ADMINISTRADOR userType overrides everything
      expect(resolveUserRole({ userType: 'ADMIN', permissions: [] })).toBe(UserRole.ADMIN);
      expect(resolveUserRole({ userType: 'ADMINISTRADOR', permissions: [] })).toBe(UserRole.ADMIN);
      expect(resolveUserRole({ permissions: ['*'] })).toBe(UserRole.ADMIN);

      // Multiple roles: ADMIN > CHEF
      expect(
        resolveUserRole({
          roles: ['MESERO', 'ADMINISTRADOR'],
          permissions: [],
        }),
      ).toBe(UserRole.ADMIN);

      // CHEF > KITCHEN > WAITER
      expect(
        resolveUserRole({
          roles: ['COCINERO', 'CHEF_MASTER', 'MESERO'],
          permissions: [],
        }),
      ).toBe(UserRole.CHEF);

      expect(
        resolveUserRole({
          roles: ['COCINERO', 'MESERO'],
          permissions: [],
        }),
      ).toBe(UserRole.KITCHEN);

      expect(
        resolveUserRole({
          roles: ['MESERO'],
          permissions: [],
        }),
      ).toBe(UserRole.WAITER);

      // Fallback via permissions
      expect(
        resolveUserRole({
          roles: [],
          permissions: ['kitchen:orders:void_error'],
        }),
      ).toBe(UserRole.CHEF);

      expect(
        resolveUserRole({
          roles: [],
          permissions: ['kitchen:queues:view'],
        }),
      ).toBe(UserRole.KITCHEN);

      expect(
        resolveUserRole({
          roles: [],
          permissions: ['orders:orders:create'],
        }),
      ).toBe(UserRole.WAITER);
    });
  });

  describe('PBAC Helpers and Module Access Guards (Stage 2)', () => {
    it('evaluates hasPermission and isAdminUser accurately', () => {
      expect(hasPermission(undefined, 'orders:orders:create')).toBe(false);
      expect(isAdminUser(null)).toBe(false);
      expect(hasKitchenModuleAccess(undefined)).toBe(false);
      expect(hasWaiterModuleAccess(undefined)).toBe(false);

      expect(hasPermission({ userType: 'ADMIN', permissions: [] }, 'kitchen:queues:view')).toBe(
        true,
      );
      expect(
        hasPermission({ userType: 'ADMINISTRADOR', permissions: [] }, 'orders:orders:void_admin'),
      ).toBe(true);
      expect(isAdminUser({ userType: 'ADMINISTRADOR', permissions: [] })).toBe(true);
      expect(hasPermission({ roles: ['ADMINISTRADOR'], permissions: [] }, 'orders:orders:create')).toBe(
        true,
      );
      expect(hasPermission({ permissions: ['*'] }, 'orders:orders:void_admin')).toBe(true);
      expect(
        hasPermission({ roles: ['MESERO'], permissions: ['orders:orders:create'] }, 'orders:orders:create'),
      ).toBe(true);
      expect(
        hasPermission({ roles: ['MESERO'], permissions: ['orders:orders:view'] }, 'orders:orders:create'),
      ).toBe(false);
    });

    it('denies waiter navigation for CHEF_MASTER even when orders:orders:view is granted', () => {
      const chefWithOrderView: ShellUser = {
        id: 'chef-1',
        userType: 'STAFF',
        roles: ['CHEF_MASTER'],
        permissions: ['kitchen:queues:view', 'kitchen:orders:start_preparation', 'orders:orders:view'],
      };

      expect(hasKitchenModuleAccess(chefWithOrderView)).toBe(true);
      expect(hasWaiterModuleAccess(chefWithOrderView)).toBe(false);

      const waiterWithViewOnly: ShellUser = {
        id: 'waiter-1',
        userType: 'STAFF',
        roles: [],
        permissions: ['orders:orders:view'],
      };
      expect(hasKitchenModuleAccess(waiterWithViewOnly)).toBe(false);
      expect(hasWaiterModuleAccess(waiterWithViewOnly)).toBe(true);

      const waiterByCreatePerm: ShellUser = {
        id: 'waiter-2',
        userType: 'STAFF',
        roles: ['MESERO'],
        permissions: ['orders:orders:create'],
      };
      expect(hasWaiterModuleAccess(waiterByCreatePerm)).toBe(true);
    });
  });

  describe('Session Storage Fallbacks', () => {
    it('retrieves stored token and user from localStorage when present', () => {
      const mockSession = {
        accessToken: 'mock-stored-jwt',
        user: {
          id: 'user-storage-1',
          roles: ['CHEF_MASTER'],
          permissions: ['kitchen:queues:view'],
        },
      };
      localStorage.setItem('fmat_restaurant_auth_session', JSON.stringify(mockSession));

      expect(getStoredSessionToken()).toBe('mock-stored-jwt');
      expect(getStoredSessionUser()).toEqual(mockSession.user);
    });

    it('gracefully handles missing or malformed localStorage', () => {
      expect(getStoredSessionToken()).toBeNull();
      expect(getStoredSessionUser()).toBeNull();

      localStorage.setItem('fmat_restaurant_auth_session', '{invalid-json');
      expect(getStoredSessionToken()).toBeNull();
      expect(getStoredSessionUser()).toBeNull();
    });
  });

  describe('App View Orchestration with FederatedModuleProps', () => {
    it('renders KdsApp directly when currentUser has kitchen role/permissions', () => {
      const chefUser: ShellUser = {
        id: 'chef-uuid-1',
        roles: ['CHEF_MASTER'],
        permissions: ['kitchen:queues:view', 'kitchen:orders:void_error'],
      };

      render(<App currentUser={chefUser} />);

      expect(screen.getByTestId('mock-kds-app')).toBeInTheDocument();
      expect(screen.getByTestId('mock-kds-app')).toHaveAttribute('data-user-role', 'chef');
      expect(screen.queryByTestId('mock-order-ticket-widget')).not.toBeInTheDocument();
      expect(screen.queryByText('Módulo Órdenes & Cocina')).not.toBeInTheDocument();
    });

    it('keeps CHEF_MASTER with orders:orders:view locked to KDS without ShellNavbar', () => {
      const chefWithOrdersView: ShellUser = {
        id: 'chef-uuid-2',
        userType: 'STAFF',
        roles: ['CHEF_MASTER'],
        permissions: ['kitchen:queues:view', 'kitchen:orders:start_preparation', 'orders:orders:view'],
      };

      render(<App currentUser={chefWithOrdersView} />);

      expect(screen.getByTestId('mock-kds-app')).toBeInTheDocument();
      expect(screen.queryByTestId('mock-order-ticket-widget')).not.toBeInTheDocument();
      expect(screen.queryByText('Módulo Órdenes & Cocina')).not.toBeInTheDocument();
    });

    it('renders OrderTicketWidget directly when currentUser has waiter role/permissions', () => {
      const waiterUser: ShellUser = {
        id: 'waiter-uuid-1',
        roles: ['MESERO'],
        permissions: ['orders:orders:view', 'orders:orders:create'],
      };

      render(<App currentUser={waiterUser} />);

      expect(screen.getByTestId('mock-order-ticket-widget')).toBeInTheDocument();
      expect(screen.getByTestId('mock-order-ticket-widget')).toHaveAttribute(
        'data-user-id',
        'waiter-uuid-1',
      );
      expect(screen.queryByTestId('mock-kds-app')).not.toBeInTheDocument();
      expect(screen.queryByText('Módulo Órdenes & Cocina')).not.toBeInTheDocument();
    });

    it('renders tabbed view switcher when currentUser is ADMIN, allowing view toggling', () => {
      const adminUser: ShellUser = {
        id: 'admin-uuid-1',
        userType: 'ADMIN',
        roles: ['ADMINISTRADOR'],
        permissions: ['*'],
      };

      render(<App currentUser={adminUser} />);

      expect(screen.getByText('Módulo Órdenes & Cocina')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Pantalla Cocina (KDS)' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Gestión de Órdenes' })).toBeInTheDocument();

      // Default view is KDS
      expect(screen.getByTestId('mock-kds-app')).toBeInTheDocument();
      expect(screen.getByTestId('mock-kds-app')).toHaveAttribute('data-user-role', 'admin');

      // Click to toggle to Ordenes
      fireEvent.click(screen.getByRole('button', { name: 'Gestión de Órdenes' }));
      expect(screen.getByTestId('mock-order-ticket-widget')).toBeInTheDocument();

      // Click back to KDS
      fireEvent.click(screen.getByRole('button', { name: 'Pantalla Cocina (KDS)' }));
      expect(screen.getByTestId('mock-kds-app')).toBeInTheDocument();
    });

    it('applies theme attribute to document element when provided in props', () => {
      render(<App theme="dark" />);
      expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    });

    it('updates document theme on valid window theme-change events and removes listener on unmount', () => {
      const { unmount } = render(<App theme="light" />);
      expect(document.documentElement.getAttribute('data-theme')).toBe('light');

      window.dispatchEvent(new CustomEvent('theme-change', { detail: 'dark' }));
      expect(document.documentElement.getAttribute('data-theme')).toBe('dark');

      window.dispatchEvent(new CustomEvent('theme-change', { detail: { theme: 'light' } }));
      expect(document.documentElement.getAttribute('data-theme')).toBe('light');

      window.dispatchEvent(new CustomEvent('theme-change', { detail: 'invalid-theme' }));
      window.dispatchEvent(new CustomEvent('theme-change', { detail: { theme: 123 } }));
      window.dispatchEvent(new Event('theme-change'));
      expect(document.documentElement.getAttribute('data-theme')).toBe('light');

      unmount();
      window.dispatchEvent(new CustomEvent('theme-change', { detail: 'dark' }));
      expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    });

    it('reads session from localStorage if currentUser prop is not passed', () => {
      const storedSession = {
        accessToken: 'jwt-123',
        user: {
          id: 'stored-waiter',
          roles: ['MESERO'],
          permissions: ['orders:orders:view'],
        },
      };
      localStorage.setItem('fmat_restaurant_auth_session', JSON.stringify(storedSession));

      render(<App />);

      expect(screen.getByTestId('mock-order-ticket-widget')).toBeInTheDocument();
      expect(screen.getByTestId('mock-order-ticket-widget')).toHaveAttribute(
        'data-user-id',
        'stored-waiter',
      );
    });

    it('resolves initial Shell view for ordenesApp (production) vs cocinaApp (cocina)', () => {
      const adminUser: ShellUser = {
        id: 'admin-uuid-1',
        userType: 'ADMIN',
        roles: ['ADMINISTRADOR'],
        permissions: ['*'],
      };
      const chefUser: ShellUser = {
        id: 'chef-uuid-1',
        roles: ['CHEF_MASTER'],
        permissions: ['kitchen:queues:view', 'orders:orders:view'],
      };
      const waiterUser: ShellUser = {
        id: 'waiter-uuid-1',
        roles: ['MESERO'],
        permissions: ['orders:orders:view', 'orders:orders:create'],
      };

      expect(resolveInitialShellView(adminUser, 'production')).toBe('ticket');
      expect(resolveInitialShellView(adminUser, 'cocina')).toBe('kds');
      expect(resolveInitialShellView(adminUser, 'development')).toBe('kds');
      expect(resolveInitialShellView(chefUser, 'production')).toBe('kds');
      expect(resolveInitialShellView(chefUser, 'cocina')).toBe('kds');
      expect(resolveInitialShellView(waiterUser, 'production')).toBe('ticket');
      expect(resolveInitialShellView(waiterUser, 'development')).toBe('ticket');
    });
  });
});

