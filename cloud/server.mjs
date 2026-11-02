import { createServer } from 'node:http';
import { createApp } from './app.mjs';
import { createLogger } from './logger.mjs';

const app = createApp({ environment: process.env.CLOUD_ENV ?? 'development', dbPath: process.env.CLOUD_DB_PATH });
const log = createLogger(app.config.logLevel);
const server = createServer(app.handler);
server.requestTimeout = 10000; server.headersTimeout = 5000; server.keepAliveTimeout = 5000;

// 未捕获异常：记录后以非零码退出，交给 systemd 重启；不吞掉、不静默降级
process.on('unhandledRejection', (reason) => { log('error', 'unhandled_rejection', { error: reason }); process.exit(1); });
process.on('uncaughtException', (error) => { log('error', 'uncaught_exception', { error }); process.exit(1); });

const shutdown = (signal) => { log('info', 'shutdown', { signal }); server.close(() => { app.db.close(); process.exit(0); }); setTimeout(() => process.exit(1), 5000).unref(); };
process.once('SIGINT', () => shutdown('SIGINT')); process.once('SIGTERM', () => shutdown('SIGTERM'));
server.listen(app.config.port, app.config.host, () => {
  // 启动快照不打印任何秘密；TMDB key 与游标密钥都只记录「是否配置」
  log('info', 'listening', {
    host: app.config.host, port: app.config.port, environment: app.config.environment,
    db_path: app.config.dbPath, log_level: app.config.logLevel, tmdb_configured: Boolean(app.config.tmdb.apiKey),
    cursor_key_persistent: app.config.cursorKeySource === 'env',
  });
  if (app.config.cursorKeySource !== 'env') {
    log('warn', 'cursor_key_ephemeral', { impact: 'cursors issued before this process started will be rejected after every restart; clients must do a full resync' });
  }
});
