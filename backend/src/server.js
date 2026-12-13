'use strict';

/**
 * Point d'entrée du serveur.
 * - vérifie la connexion PostgreSQL avant d'accepter du trafic ;
 * - expose /api/v1 ;
 * - arrêt propre sur SIGINT/SIGTERM (fermeture des connexions).
 */
const config = require('./config/env');
const logger = require('./lib/logger');
const { connect, disconnect } = require('./lib/db');
const { createApp } = require('./app');

const start = async () => {
  const app = createApp();

  try {
    await connect();
  } catch (error) {
    logger.error('database.unreachable', { message: error.message });
    logger.error('startup.aborted', {
      hint: 'Vérifiez DATABASE_URL et que PostgreSQL est démarré (sudo systemctl start postgresql).',
    });
    process.exitCode = 1;
    return null;
  }

  const server = app.listen(config.port, '0.0.0.0', () => {
    logger.info('server.listening', {
      port: config.port,
      env: config.env,
      api: `${config.apiPrefix}/health`,
      frontend: `http://localhost:${config.port}`,
    });
  });

  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 66_000;

  const shutdown = async (signal) => {
    logger.info('server.shutdown', { signal });
    server.close(async () => {
      await disconnect();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('unhandledRejection', (reason) => {
    logger.error('process.unhandled_rejection', { message: String(reason?.message || reason) });
  });
  process.on('uncaughtException', (error) => {
    logger.error('process.uncaught_exception', { message: error.message, stack: error.stack?.split('\n')[1] });
    shutdown('uncaughtException');
  });

  return server;
};

if (require.main === module) start();

module.exports = { start };
