'use strict';

/**
 * Construction de l'application Express.
 * Séparée du démarrage serveur pour permettre les tests HTTP sans port réseau.
 */
const path = require('node:path');
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const session = require('express-session');
const PgSession = require('connect-pg-simple')(session);

const config = require('./config/env');
const logger = require('./lib/logger');
const { errorHandler, notFound } = require('./lib/errors');
const { requestId } = require('./utils/request');
const { originGuard } = require('./middleware/originGuard');
const { loadUser } = require('./middleware/auth');
const routes = require('./routes');

const buildSessionStore = () => {
  if (config.isTest) {
    // Les tests n'ont pas besoin de persister les sessions entre processus.
    return new session.MemoryStore();
  }
  const { Pool } = require('pg');
  const pool = new Pool({
    connectionString: config.resolveDatabaseUrl(),
    max: 5,
    idleTimeoutMillis: 30_000,
  });
  return new PgSession({
    pool,
    tableName: 'sessions',
    createTableIfMissing: false,
    pruneSessionInterval: 60 * 15,
  });
};

const createApp = ({ withStatic = true } = {}) => {
  const app = express();

  app.disable('x-powered-by');
  if (config.trustProxy) app.set('trust proxy', 1);

  app.use(requestId);

  /* Sécurité des en-têtes. La CSP est adaptée au frontend existant :
     scripts locaux + jsPDF, styles inline du thème, images locales et data:. */
  app.use(helmet({
    contentSecurityPolicy: {
      useDefaults: true,
      directives: {
        'default-src': ["'self'"],
        // Le frontend existant utilise des blocs <script> inline : on autorise
        // l'inline (pas d'origine tierce), le reste de la CSP reste strict.
        'script-src': ["'self'", "'unsafe-inline'"],
        'style-src': ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        'font-src': ["'self'", 'https://fonts.gstatic.com', 'data:'],
        'img-src': ["'self'", 'data:', 'blob:'],
        'connect-src': ["'self'"],
        'frame-ancestors': ["'self'"],
        'object-src': ["'none'"],
      },
    },
    // HSTS n'a de sens qu'en HTTPS : l'activer en développement ferait
    // mémoriser le navigateur sur http://localhost et casserait la démo.
    strictTransportSecurity: config.isProduction ? { maxAge: 31536000, includeSubDomains: true } : false,
    crossOriginEmbedderPolicy: false,
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  }));

  app.use(cors({
    origin(origin, callback) {
      if (!origin) return callback(null, true);
      if (config.allowedOrigins.includes(origin)) return callback(null, true);
      return callback(null, false);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    maxAge: 600,
  }));

  app.use(express.json({ limit: '200kb' }));
  app.use(express.urlencoded({ extended: false, limit: '100kb' }));
  app.use(cookieParser());

  app.use(session({
    name: 'pedicare.sid',
    secret: config.sessionSecret,
    store: buildSessionStore(),
    resave: false,
    saveUninitialized: false,
    rolling: true,
    secretRotation: false,
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      secure: config.isProduction,
      maxAge: config.sessionTtlMs,
      path: '/',
    },
  }));

  app.use(originGuard);
  app.use(loadUser);

  // Journal d'accès minimal (méthode, route, statut, durée) — sans corps ni cookie.
  app.use((req, res, next) => {
    const startedAt = process.hrtime.bigint();
    res.on('finish', () => {
      const ms = Number(process.hrtime.bigint() - startedAt) / 1e6;
      logger.debug('http', {
        requestId: req.id,
        method: req.method,
        path: req.path,
        status: res.statusCode,
        ms: Math.round(ms),
        userId: req.user?.id || null,
      });
    });
    next();
  });

  app.use(config.apiPrefix, routes);

  // Service du frontend statique : un seul serveur, aucune requête cross-origin.
  if (withStatic) {
    app.use(express.static(config.frontendDir, {
      index: 'index.html',
      extensions: ['html'],
      setHeaders(res, filePath) {
        if (/\.(html|js|css)$/.test(filePath)) res.setHeader('Cache-Control', 'no-cache');
      },
    }));
    // Toute route inconnue hors API renvoie l'accueil (le frontend gère ses liens).
    app.get(/^(?!\/api).*/, (req, res, next) => {
      if (path.extname(req.path)) return next();
      return res.sendFile(path.join(config.frontendDir, 'index.html'));
    });
  }

  app.use((req, _res, next) => next(notFound(`Route inconnue : ${req.method} ${req.path}`)));
  app.use(errorHandler(logger));

  return app;
};

module.exports = { createApp };
