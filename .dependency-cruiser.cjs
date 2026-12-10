const privateRepositories = {
  access: 'session',
  accounts: 'accounts',
  reports: 'reports',
};

module.exports = {
  forbidden: [
    {
      name: 'web-cannot-import-backend',
      severity: 'error',
      from: { path: '^frontend/' },
      to: { path: '^(backend|dist)/' },
    },
    {
      name: 'backend-cannot-import-web',
      severity: 'error',
      from: { path: '^backend/' },
      to: { path: '^frontend/' },
    },
    ...Object.entries(privateRepositories).map(([domain, repository]) => ({
      name: `${domain}-repository-is-private`,
      severity: 'error',
      from: { path: '^backend/src/', pathNot: `^backend/src/${domain}/` },
      to: { path: `^backend/src/${domain}/${repository}\\.repository\\.ts$` },
    })),
  ],
  options: {
    doNotFollow: { path: '(^|/)node_modules/|^dist/' },
    exclude: { path: '^frontend/dist/' },
    tsPreCompilationDeps: true,
  },
};
