// PM2 process file for the marketing page. Run `yarn build` first, then:
//   pm2 startOrReload ecosystem.config.cjs
// deploy\windows\deploy.bat does both.
// `.cjs` because package.json sets "type": "module" and PM2 loads this with require().
module.exports = {
  apps: [
    {
      name: 'laconic-ai-landing',
      cwd: __dirname,
      script: './node_modules/serve/build/main.js',
      // No -s: every language is a real page and unknown addresses get 404.html.
      args: `dist -l ${process.env.LANDING_PORT || 4514} --no-port-switching`,
      instances: 1,
      autorestart: true,
      watch: false,
      max_memory_restart: '512M',
      env: { NODE_ENV: 'production' },
    },
  ],
}
