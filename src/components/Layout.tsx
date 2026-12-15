
import React, { memo, useMemo } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { LayoutDashboard, Plus, CheckSquare, BarChart3, Car, User, LogOut, Users, Building, TrendingUp, Briefcase, Megaphone, Tractor, PlaneTakeoff, HardDrive, MonitorSmartphone, BookUser, Sunrise, Target } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useProfile } from '@/hooks/useProfile';
import { useUserRole } from '@/hooks/useUserRole';
import { useSessionSecurity } from '@/hooks/useSessionSecurity';
import { getVersionInfo, formatVersion } from '@/config/version';
import { ForceUpdateButton } from '@/components/ForceUpdateButton';
import { getRoleLabel, isRacEquivalentRole } from '@/lib/roles';
import { canAccessRacPipeline } from '@/lib/racPipeline';
import { NotificationBell } from '@/components/notifications/NotificationBell';
import { Bell } from 'lucide-react';
import { FilialSelector } from '@/components/FilialSelector';

interface LayoutProps {
  children: React.ReactNode;
}

// Memoize navigation items to prevent unnecessary re-renders
const useNavigationItems = () => {
  return useMemo(() => ({
    navItems: [
      {
        path: '/comunicados',
        icon: Megaphone,
        label: 'Comunicados e Destaques'
      },
      {
        path: '/meu-dia',
        icon: Sunrise,
        label: 'Meu Dia'
      },
      {
        path: '/create-task',
        icon: LayoutDashboard,
        label: 'Nova Tarefa'
      }, 
      {
        path: '/dashboard',
        icon: TrendingUp,
        label: 'Dashboard'
      }, 
      {
        path: '/campaigns',
        icon: Megaphone,
        label: 'Campanhas'
      },
      {
        path: '/crm',
        icon: Briefcase,
        label: 'CRM'
      },
      {
        path: '/reports',
        icon: BarChart3,
        label: 'Relatórios'
      },
      {
        path: '/equipamentos',
        icon: Tractor,
        label: 'Parque de Máquinas'
      },
      {
        path: '/pops',
        icon: Target,
        label: 'POPS 2026'
      },
      {
        path: '/oportunidades-rac',
        icon: Target,
        label: 'Oportunidades RAC'
      }
    ],
    managementItems: [
      {
        path: '/projecao',
        icon: Target,
        label: 'Projeção'
      },
      {
        path: '/management',
        icon: BarChart3,
        label: 'Análise Gerencial'
      }
    ],
    adminItems: [
      {
        path: '/users',
        icon: Users,
        label: 'Usuários'
      }, 
      {
        path: '/filiais',
        icon: Building,
        label: 'Filiais'
      },
      {
        path: '/diagnostico-midia',
        icon: HardDrive,
        label: 'Diagnóstico de Mídia'
      },
      {
        path: '/revisao-clientes',
        icon: BookUser,
        label: 'Revisão de Clientes'
      }
    ]
  }), []);
};

// Rótulos centralizados em src/lib/roles.ts

// Memoize navigation link component to prevent unnecessary re-renders
const NavLink = memo(({ item, isActive, className }: { 
  item: { path: string; icon: React.ComponentType<any>; label: string }; 
  isActive: boolean;
  className?: string;
}) => (
  <Link 
    to={item.path} 
    className={`${className} ${isActive ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground'}`}
  >
    <item.icon className="h-4 w-4" />
    <span>{item.label}</span>
  </Link>
));

NavLink.displayName = 'NavLink';

export const Layout: React.FC<LayoutProps> = memo(({ children }) => {
  const location = useLocation();
  const { user, signOut } = useAuth();
  const { profile, isAdmin } = useProfile();
  const { isAdmin: hasAdminRole, isManager, isSupervisor, rawRoles } = useUserRole();
  
  // Initialize session security monitoring
  useSessionSecurity();
  
  const { navItems: allNavItems, managementItems, adminItems } = useNavigationItems();
  const navItems = useMemo(() => allNavItems.filter(i => i.path !== '/oportunidades-rac' || canAccessRacPipeline(rawRoles as string[])), [allNavItems, rawRoles]);
  // All roles can access Management - simplified view for consultants/RAC
  const canSeeManagement = !!profile;
  const canSeeVacations = hasAdminRole || isManager || isSupervisor || rawRoles.some(r => isRacEquivalentRole(r as string));
  const vacationItem = { path: '/vacations', icon: PlaneTakeoff, label: 'Agenda de Férias' };
  const canSeeUserVersions = hasAdminRole || isManager;
  const canSeeProjecao = hasAdminRole || isManager || isSupervisor;
  const versionsItem = { path: '/versoes-usuarios', icon: MonitorSmartphone, label: 'Versões dos Usuários' };

  
  // Memoize active path check to prevent recalculation on every render
  const isActive = useMemo(() => (path: string) => location.pathname === path, [location.pathname]);
  
  const handleLogout = useMemo(() => async () => {
    await signOut();
  }, [signOut]);

  const userDisplayName = useMemo(() => user?.email || 'Usuário', [user?.email]);
  
  // Get version info for footer
  const versionInfo = useMemo(() => getVersionInfo(), []);

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="bg-card border-b shadow-sm">
        <div className="container mx-auto px-2 sm:px-4 py-2 sm:py-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2 sm:space-x-4">
              <div className="flex items-center space-x-1 sm:space-x-2">
                <Car className="h-6 w-6 sm:h-8 sm:w-8 text-primary" />
                <h1 className="text-lg sm:text-2xl font-bold text-foreground">Gestão de Vendas de Peças</h1>
              </div>
            </div>
            
            <div className="flex items-center space-x-2 sm:space-x-4">
              <FilialSelector />
              <NotificationBell />
              <div className="flex items-center space-x-3">
                <div className="w-8 h-8 bg-primary rounded-full flex items-center justify-center">
                  <User className="h-4 w-4 text-primary-foreground" />
                </div>
                <div className="hidden sm:flex flex-col text-right">
                  <span className="text-sm font-medium text-foreground">{profile?.name || userDisplayName}</span>
                  <div className="flex flex-col text-xs text-muted-foreground">
                    <span>{profile?.role ? getRoleLabel(profile.role) : 'Usuário'}</span>
                    {profile?.filial_nome && <span>{profile.filial_nome}</span>}
                  </div>
                </div>
              </div>
              <ForceUpdateButton />
              <Button variant="ghost" size="icon" onClick={handleLogout} title="Sair" className="h-8 w-8 sm:h-10 sm:w-10">
                <LogOut className="h-4 w-4 sm:h-5 sm:w-5" />
              </Button>
            </div>
          </div>
        </div>
      </header>

      <div className="container mx-auto px-2 sm:px-4 py-2 sm:py-6">
        <div className="flex flex-col lg:flex-row gap-2 lg:gap-6">
          {/* Sidebar - Hidden on mobile, visible on desktop */}
          <aside className="hidden lg:block w-64 space-y-2">
            <Card className="p-4">
              <nav className="space-y-1">
                {navItems.map(item => (
                  <NavLink 
                    key={item.path}
                    item={item}
                    isActive={isActive(item.path)}
                    className="flex items-center space-x-3 px-3 py-2 rounded-md text-sm font-medium transition-all"
                  />
                ))}

                {canSeeManagement && managementItems.filter(i => i.path !== '/projecao' || canSeeProjecao).map(item => (
                  <NavLink 
                    key={item.path}
                    item={item}
                    isActive={isActive(item.path)}
                    className="flex items-center space-x-3 px-3 py-2 rounded-md text-sm font-medium transition-all"
                  />
                ))}

                {!isAdmin && canSeeVacations && (
                  <NavLink
                    key={vacationItem.path}
                    item={vacationItem}
                    isActive={isActive(vacationItem.path)}
                    className="flex items-center space-x-3 px-3 py-2 rounded-md text-sm font-medium transition-all"
                  />
                )}

                {isAdmin && (
                  <>
                    <div className="border-t pt-2 mt-2">
                      <p className="text-xs font-semibold text-muted-foreground px-3 py-2">ADMINISTRAÇÃO</p>
                    </div>
                    {canSeeVacations && (
                      <NavLink
                        key={vacationItem.path}
                        item={vacationItem}
                        isActive={isActive(vacationItem.path)}
                        className="flex items-center space-x-3 px-3 py-2 rounded-md text-sm font-medium transition-all"
                      />
                    )}
                    {adminItems.map(item => (
                      <NavLink 
                        key={item.path}
                        item={item}
                        isActive={isActive(item.path)}
                        className="flex items-center space-x-3 px-3 py-2 rounded-md text-sm font-medium transition-all"
                      />
                    ))}
                    {canSeeUserVersions && (
                      <NavLink
                        key={versionsItem.path}
                        item={versionsItem}
                        isActive={isActive(versionsItem.path)}
                        className="flex items-center space-x-3 px-3 py-2 rounded-md text-sm font-medium transition-all"
                      />
                    )}
                  </>
                )}

                {!isAdmin && canSeeUserVersions && (
                  <NavLink
                    key={versionsItem.path}
                    item={versionsItem}
                    isActive={isActive(versionsItem.path)}
                    className="flex items-center space-x-3 px-3 py-2 rounded-md text-sm font-medium transition-all"
                  />
                )}

                {hasAdminRole && <NavLink item={{ path: '/admin/notificacoes', icon: Bell, label: 'Notificações' }} isActive={isActive('/admin/notificacoes')} className="flex items-center space-x-3 px-3 py-2 rounded-md text-sm font-medium" />}
              </nav>
            </Card>
          </aside>

          {/* Mobile Navigation */}
          <div className="lg:hidden mb-4">
            <Card className="p-2">
              <nav className="flex overflow-x-auto space-x-2 pb-2">
                {navItems.map(item => (
                  <NavLink 
                    key={item.path}
                    item={item}
                    isActive={isActive(item.path)}
                    className="flex flex-col items-center space-y-1 px-3 py-2 rounded-md text-xs font-medium transition-all whitespace-nowrap min-w-fit"
                  />
                ))}
                
                {canSeeManagement && managementItems.filter(i => i.path !== '/projecao' || canSeeProjecao).map(item => (
                  <NavLink 
                    key={item.path}
                    item={item}
                    isActive={isActive(item.path)}
                    className="flex flex-col items-center space-y-1 px-3 py-2 rounded-md text-xs font-medium transition-all whitespace-nowrap min-w-fit"
                  />
                ))}

                {isAdmin && adminItems.map(item => (
                  <NavLink 
                    key={item.path}
                    item={item}
                    isActive={isActive(item.path)}
                    className="flex flex-col items-center space-y-1 px-3 py-2 rounded-md text-xs font-medium transition-all whitespace-nowrap min-w-fit"
                  />
                ))}

                {canSeeUserVersions && (
                  <NavLink
                    key={versionsItem.path}
                    item={versionsItem}
                    isActive={isActive(versionsItem.path)}
                    className="flex flex-col items-center space-y-1 px-3 py-2 rounded-md text-xs font-medium transition-all whitespace-nowrap min-w-fit"
                  />
                )}



                {hasAdminRole && <NavLink item={{ path: '/admin/notificacoes', icon: Bell, label: 'Notificações' }} isActive={isActive('/admin/notificacoes')} className="flex flex-col items-center space-y-1 px-3 py-2 rounded-md text-xs font-medium whitespace-nowrap" />}
                {canSeeVacations && (
                  <NavLink
                    key={vacationItem.path}
                    item={vacationItem}
                    isActive={isActive(vacationItem.path)}
                    className="flex flex-col items-center space-y-1 px-3 py-2 rounded-md text-xs font-medium transition-all whitespace-nowrap min-w-fit"
                  />
                )}

              </nav>
            </Card>
          </div>

          {/* Main Content */}
          <main className="flex-1 min-w-0">
            <div className="animate-fade-in">
              {children}
            </div>
          </main>
        </div>
        
        {/* Footer com versão - discreto */}
        <footer className="mt-8 pt-4 border-t border-border/50">
          <div className="text-center">
            <p className="text-xs text-muted-foreground/60">
              {formatVersion(versionInfo)}
            </p>
          </div>
        </footer>
      </div>
    </div>
  );
});

Layout.displayName = 'Layout';
