export const queryKeys = {
  me: ['me'] as const,
  pricing: ['pricing'] as const,
  adminDashboard: ['admin', 'dashboard'] as const,
  adminUsers: (params: Record<string, unknown>) => ['admin', 'users', params] as const,
  adminUser: (userId: string) => ['admin', 'users', userId] as const,
  adminUserActivity: (userId: string) => ['admin', 'users', userId, 'activity'] as const,
  adminUserPayments: (userId: string) => ['admin', 'users', userId, 'payments'] as const,
  adminUserProjects: (userId: string, params: Record<string, unknown>) =>
    ['admin', 'users', userId, 'projects', params] as const,
  adminUserSessions: (userId: string, params: Record<string, unknown>) =>
    ['admin', 'users', userId, 'sessions', params] as const,
  adminUserSession: (userId: string, sessionId: string) =>
    ['admin', 'users', userId, 'sessions', sessionId] as const,
  adminUserSessionEvents: (userId: string, sessionId: string) =>
    ['admin', 'users', userId, 'sessions', sessionId, 'events'] as const,
  departments: ['departments'] as const,
  adminWorkspaces: (params: Record<string, unknown>) => ['admin', 'workspaces', params] as const,
  adminUsage: (params: Record<string, unknown>) => ['admin', 'usage', params] as const,
  adminAuditLogs: (params: Record<string, unknown>) => ['admin', 'audit-logs', params] as const,
};
