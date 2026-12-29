import {
  BookOpen,
  ChevronDown,
  ChevronRight,
  CreditCard,
  type LucideIcon,
  LogOut,
  Moon,
  PanelLeft,
  Search,
  Settings,
  Shield,
  Sun,
  User as UserIcon,
} from 'lucide-react';
import { useState } from 'react';
import { Link, NavLink } from 'react-router';
import type { PermissionCode } from '@/api/types';
import { useAuth } from '@/auth/AuthProvider';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { LanguageMenu } from '@/components/shared/LanguageMenu';
import { useI18n } from '@/i18n';
import { cn } from '@/lib/utils';
import { installationGuideUrl, openExternalLink, pricingUrl } from '@/lib/externalLinks';
import { useUiStore } from '@/stores/ui';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  end?: boolean;
  permission?: PermissionCode;
}

interface SidebarProps {
  adminNav: NavItem[];
  onOpenSearch: () => void;
  onOpenProfile: () => void;
  onOpenSettings: () => void;
  onToggleTheme: () => void;
  onSignOut?: () => void;
}

const ROW =
  'flex h-8 w-full items-center gap-2.5 rounded-lg px-2.5 text-[13px] transition-colors duration-150 cursor-pointer';
const ROW_IDLE = 'text-muted-foreground hover:bg-accent hover:text-foreground';
const ROW_ACTIVE = 'bg-accent text-foreground';

function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '')).toUpperCase() || '?';
}

function NavRow({ item, collapsed }: { item: NavItem; collapsed: boolean }) {
  const Icon = item.icon;
  return (
    <NavLink
      to={item.to}
      end={item.end}
      title={collapsed ? item.label : undefined}
      aria-label={collapsed ? item.label : undefined}
      className={({ isActive }) => cn(ROW, isActive ? ROW_ACTIVE : ROW_IDLE)}
    >
      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
      {!collapsed && <span className="truncate">{item.label}</span>}
    </NavLink>
  );
}

export function Sidebar({
  adminNav,
  onOpenSearch,
  onOpenProfile,
  onOpenSettings,
  onToggleTheme,
  onSignOut,
}: SidebarProps) {
  const { t } = useI18n();
  const { user } = useAuth();
  const collapsed = useUiStore((s) => s.sidebarCollapsed);
  const toggleSidebar = useUiStore((s) => s.toggleSidebar);
  const theme = useUiStore((s) => s.theme);
  const guideUrl = installationGuideUrl();
  const priceUrl = pricingUrl();
  const [adminOpen, setAdminOpen] = useState(true);

  return (
    <aside
      aria-label={t('nav.main')}
      className={cn(
        'relative z-10 flex shrink-0 flex-col border-r border-border bg-sidebar text-sidebar-foreground transition-[width] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]',
        collapsed ? 'w-14' : 'w-[260px]',
      )}
    >
      <div className={cn('flex items-center gap-1 px-2', collapsed ? 'min-h-12 flex-col justify-center py-2' : 'h-12')}>
        <button
          type="button"
          onClick={toggleSidebar}
          aria-label={collapsed ? t('nav.expandSidebar') : t('nav.collapseSidebar')}
          className="rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground cursor-pointer"
        >
          <PanelLeft className="h-4 w-4" aria-hidden="true" />
        </button>
        {!collapsed && (
          <Link to="/" className="min-w-0 flex-1 truncate px-1 text-[13px] font-medium text-foreground">
            ctu
          </Link>
        )}
      </div>

      <nav className="space-y-0.5 px-2">
        <button
          type="button"
          onClick={onOpenSearch}
          aria-label={t('nav.searchAria')}
          title={collapsed ? t('nav.search') : undefined}
          className={cn(ROW, ROW_IDLE)}
        >
          <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
          {!collapsed && (
            <>
              <span className="flex-1 text-left">{t('nav.search')}</span>
              <kbd className="font-mono text-[10px]">Ctrl K</kbd>
            </>
          )}
        </button>
        {adminNav.length > 0 && (
          <>
            <button
              type="button"
              aria-expanded={adminOpen}
              onClick={() => setAdminOpen(!adminOpen)}
              title={collapsed ? t('nav.administration') : undefined}
              aria-label={t('nav.administration')}
              className={cn(ROW, ROW_IDLE)}
            >
              <Shield className="h-4 w-4 shrink-0" aria-hidden="true" />
              {!collapsed && (
                <>
                  <span className="flex-1 text-left">{t('nav.administration')}</span>
                  {adminOpen ? (
                    <ChevronDown className="h-3 w-3" aria-hidden="true" />
                  ) : (
                    <ChevronRight className="h-3 w-3" aria-hidden="true" />
                  )}
                </>
              )}
            </button>
            {adminOpen && (
              <div className={cn('space-y-0.5', !collapsed && 'pl-4')}>
                {adminNav.map((item) => (
                  <NavRow key={item.to} item={item} collapsed={collapsed} />
                ))}
              </div>
            )}
          </>
        )}
      </nav>

      <div className="flex-1" />

      <div className="border-t border-border p-2">
        <div
          className={cn(
            'flex items-center gap-1',
            collapsed && 'flex-col',
          )}
        >
          {user && (
            <DropdownMenu>
              <DropdownMenuTrigger
                aria-label={t('nav.account', { name: user.display_name })}
                className="flex min-w-0 flex-1 items-center gap-2 rounded-lg p-1.5 text-left hover:bg-accent cursor-pointer"
              >
                <span
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-secondary text-[10px] font-semibold text-foreground"
                  aria-hidden="true"
                >
                  {initials(user.display_name)}
                </span>
                {!collapsed && (
                  <span className="min-w-0">
                    <span className="block truncate text-[13px] font-medium text-foreground">
                      {user.display_name}
                    </span>
                    <span className="block truncate text-[11px] text-muted-foreground">
                      {user.roles.join(', ')}
                    </span>
                  </span>
                )}
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" side="top" className="w-60">
                <DropdownMenuLabel>
                  <div className="truncate font-semibold text-foreground">{user.display_name}</div>
                  <div className="truncate text-[11px] font-normal text-muted-foreground">
                    @{user.username} · {user.roles.join(', ')}
                  </div>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={onOpenSettings}>
                  <Settings className="h-4 w-4" />
                  {t('settings.title')}
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={onOpenProfile}>
                  <UserIcon className="h-4 w-4" />
                  {t('nav.profile')}
                </DropdownMenuItem>
                {guideUrl && (
                  <DropdownMenuItem onSelect={() => openExternalLink(guideUrl)}>
                    <BookOpen className="h-4 w-4" />
                    {t('nav.installationGuide')}
                  </DropdownMenuItem>
                )}
                {priceUrl && (
                  <DropdownMenuItem onSelect={() => openExternalLink(priceUrl)}>
                    <CreditCard className="h-4 w-4" />
                    {t('nav.pricing')}
                  </DropdownMenuItem>
                )}
                {onSignOut && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      onSelect={onSignOut}
                      className="text-destructive focus:text-destructive"
                    >
                      <LogOut className="h-4 w-4" />
                      {t('nav.signOut')}
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? t('nav.lightTheme') : t('nav.darkTheme')}
            className="rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground cursor-pointer"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
          <LanguageMenu />
        </div>
      </div>
    </aside>
  );
}
