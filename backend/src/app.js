const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const session = require('express-session');
const rateLimit = require('express-rate-limit');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const env = require('./config/env');
const { checkDatabase } = require('./config/database');
const admission = require('./middlewares/admission');
const requestQuota = require('./middlewares/requestQuota');
const errorHandler = require('./middlewares/errorHandler');
const auditService = require('./services/auditService');
const { cookieOptions, anonymousMaxAge } = require('./config/sessionPolicy');
const privateCacheControl = 'private, no-store';

function createApp(options = {}) {
  if (Object.keys(options).length && env.NODE_ENV !== 'test') throw new Error('Injeções de teste permitidas apenas em NODE_ENV=test.');
  const app = express();
  const routes = {
    auth: require('./routes/auth.routes'),
    clients: require('./routes/clients.routes'),
    collaborators: require('./routes/collaborators.routes'),
    crm: require('./routes/crm.routes'),
    proposals: require('./routes/proposals.routes'),
    services: require('./routes/services.routes'),
    consulting: require('./routes/consulting.routes'),
    orders: require('./routes/orders.routes'),
    fleet: require('./routes/fleet.routes'),
    trips: require('./routes/trips.routes'),
    custody: require('./routes/custody.routes'),
    routes: require('./routes/routes.routes'),
    financial: require('./routes/financial.routes'),
    advances: require('./routes/advances.routes'),
    reports: require('./routes/reports.routes'),
    attachments: require('./routes/attachments.routes'),
    actions: require('./routes/actions.routes')
  };
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    req.requestId = crypto.randomUUID();
    res.set('x-request-id', req.requestId);
    // Local ERP demo: block search engine indexing and archiving
    res.set('X-Robots-Tag', 'noindex, nofollow, noarchive, nosnippet');
    res.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
    next();
  });
  app.use(helmet({
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        scriptSrcAttr: ["'none'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        fontSrc: ["'self'", "data:"],
        imgSrc: ["'self'", "data:", "blob:", "https://*.tile.openstreetmap.org", "https://mt1.google.com"],
        connectSrc: ["'self'", "https://router.project-osrm.org", "https://nominatim.openstreetmap.org"],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
        frameSrc: ["'none'"],
        manifestSrc: ["'self'"],
        workerSrc: ["'self'", 'blob:'],
        upgradeInsecureRequests: []
      }
    },
    crossOriginEmbedderPolicy: false,
    frameguard: { action: 'deny' },
    referrerPolicy: { policy: 'same-origin' }
  }));
  app.use('/api/v1', (req, res, next) => { res.set('Cache-Control', privateCacheControl); next(); });
  app.use((req, res, next) => cors({
    origin(origin, callback) {
      if (!origin || origin === env.CORS_ORIGIN) return callback(null, true);
      callback(Object.assign(new Error('Origem não autorizada.'), { statusCode: 403 }));
    },
    credentials: true,
    methods: ['GET','POST','PUT','PATCH','DELETE','OPTIONS'],
    allowedHeaders: ['Content-Type','x-csrf-token','x-request-id','x-idempotency-key'],
  })(req, res, next));
  // Rate limiting global da API: previne DoS, enumeração em massa e exaustão de conexões do banco
  app.use('/api/v1', rateLimit({
    windowMs: 60 * 1000,
    limit: env.NODE_ENV === 'test' ? 10000 : 90,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: { code: 'API_RATE_LIMIT', message: 'Muitas requisições. Aguarde um instante antes de continuar.' } }
  }));
  app.use('/api/v1/auth/login', rateLimit({
    windowMs: 15 * 60 * 1000, limit: 12, standardHeaders: true, legacyHeaders: false,
    async handler(req, res) {
      if (req.rateLimit.used === req.rateLimit.limit + 1) {
        await auditService.logRejectedLogin('AUTH_LOGIN_BLOCKED', req.ip);
      }
      res.status(429).json({ error: { code: 'LOGIN_RATE_LIMIT', message: 'Muitas tentativas. Aguarde antes de tentar novamente.' } });
    }
  }));
  app.use('/api/v1', admission());
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: false, limit: '1mb' }));
  const probe = options.checkDatabase || checkDatabase;
  app.get('/api/v1/health', async (req, res) => {
    const database = await probe();
    res.json({ status: database.ready ? 'OK' : 'DEGRADED', app: 'MC Logistics ERP API', database: { ready: database.ready } });
  });
  app.get('/api/v1/health/ready', async (req, res) => {
    const { ready } = await probe();
    res.status(ready ? 200 : 503).json({ database: { ready } });
  });
  // No session writes or business requests against an unprepared database.
  app.use('/api/v1', async (req, res, next) => {
    if (req.path !== '/auth/login') return next();
    const database = await probe();
    if (!database.ready) return res.status(503).json({ error: { code: 'DATABASE_UNAVAILABLE', message: 'Banco de dados indisponível ou não preparado.', requestId: req.requestId } });
    next();
  });
  const store = options.sessionStore || require('./config/sessionStore')();
  app.locals.sessionStore = store;
  app.use('/api/v1', session({
    name: 'mclog_sid', secret: env.SESSION_SECRET, store,
    resave: false, saveUninitialized: false, rolling: true,
    cookie: { ...cookieOptions, maxAge: anonymousMaxAge },
  }));
  app.get('/api/v1/auth/csrf', async (req, res, next) => {
    try {
      if (env.NODE_ENV !== 'test' && !await requestQuota.reserveCsrf(req.ip || 'unknown')) {
        return res.set('Retry-After', '60').status(429).json({ error: { code: 'API_RATE_LIMIT', message: 'Tente novamente em um minuto.' } });
      }
      if (!req.session.csrfToken) req.session.csrfToken = crypto.randomBytes(24).toString('hex');
      res.json({ csrfToken: req.session.csrfToken });
    } catch (error) { next(error); }
  });
  for (const [domain, router] of Object.entries(routes)) app.use(`/api/v1/${domain}`, router);
  app.use('/api', (req, res) => res.status(404).json({ error: { code: 'ROUTE_NOT_FOUND', message: 'Rota não encontrada.', requestId: req.requestId } }));

  // Serve a local production build when frontend/dist exists.
  const frontendDist = path.resolve(__dirname, '../../frontend/dist');
  if (env.SERVE_STATIC_FRONTEND === 'true' && fs.existsSync(frontendDist)) {
    app.use(express.static(frontendDist, {
      index: false,
      setHeaders(res, file) {
        if (path.extname(file) === '.html') res.setHeader('Cache-Control', privateCacheControl);
      }
    }));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api')) return next();
      res.set('Cache-Control', privateCacheControl).sendFile(path.join(frontendDist, 'index.html'));
    });
  }

  app.use(errorHandler);
  return app;
}
module.exports = createApp;
