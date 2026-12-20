const fs = require('node:fs');
const path = require('node:path');
const { randomBytes } = require('node:crypto');
const { spawn, spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const runtime = path.join(root, '.runtime');
const data = path.join(runtime, 'postgres');
const credentialsFile = path.join(runtime, 'demo.local.json');
const prisma = path.join(root, 'node_modules/prisma/build/index.js');
const schema = path.join(root, 'backend/prisma/schema.prisma');
const demoDb = 'mclog_erp_demo';
const testDb = 'mclog_erp_test';
const databasePort = localPort('MCLOG_PG_PORT', 55449);
const appPort = localPort('MCLOG_APP_PORT', 58912);
const applicationRole = 'mclog_demo';
const bootstrapRole = 'mclog_bootstrap';
const windows = process.platform === 'win32';
let bin;

function localPort(name, fallback) {
  const value = process.env[name];
  if (value === undefined) return fallback;
  if (!/^\d{1,5}$/.test(value) || Number(value) < 1024 || Number(value) > 65535) {
    throw new Error(name + ' deve ser uma porta entre 1024 e 65535.');
  }
  return Number(value);
}

function postgresBin() {
  if (process.env.MCLOG_PG_BIN) return path.resolve(process.env.MCLOG_PG_BIN);
  const probe = spawnSync('pg_config', ['--bindir'], { encoding: 'utf8', windowsHide: true });
  if (probe.status === 0) return probe.stdout.trim();
  if (windows) {
    const fallback = path.join(process.env.ProgramFiles || 'C:/Program Files', 'PostgreSQL/18/bin');
    if (fs.existsSync(path.join(fallback, 'pg_ctl.exe'))) return fallback;
  }
  return '';
}

function pg(tool) {
  const executable = windows ? tool + '.exe' : tool;
  return bin ? path.join(bin, executable) : executable;
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { cwd: root, stdio: 'inherit', windowsHide: true, ...options });
  if (result.error?.code === 'ENOENT') {
    throw new Error(`Executável ${path.basename(command)} não encontrado. Confira a instalação e o PATH.`);
  }
  if (result.error || result.status !== 0) {
    throw new Error(`${path.basename(command)} falhou (código ${result.status ?? result.error?.code ?? 'indisponível'}).`);
  }
  return result.stdout;
}

function loadCredentials() {
  fs.mkdirSync(runtime, { recursive: true, mode: 0o700 });
  if (!fs.existsSync(credentialsFile)) {
    if (fs.existsSync(path.join(data, 'PG_VERSION'))) {
      throw new Error('O banco local existe, mas o arquivo de credenciais local está ausente.');
    }
    const secret = () => randomBytes(32).toString('hex');
    const initial = { bootstrap: secret(), database: secret(), session: secret() };
    fs.writeFileSync(credentialsFile, JSON.stringify(initial), { flag: 'wx', mode: 0o600 });
  }
  const credentials = JSON.parse(fs.readFileSync(credentialsFile, 'utf8'));
  if (['bootstrap', 'database', 'session'].some(key => !/^[a-f0-9]{64}$/.test(credentials[key]))) {
    throw new Error('Credenciais locais inválidas.');
  }
  return credentials;
}

function initialize(credentials) {
  if (fs.existsSync(path.join(data, 'PG_VERSION'))) return;
  const passFile = path.join(runtime, 'init-password');
  fs.writeFileSync(passFile, credentials.bootstrap + '\n', { flag: 'wx', mode: 0o600 });
  try {
    run(pg('initdb'), ['-D', data, '-U', bootstrapRole, '-A', 'scram-sha-256',
      '--pwfile=' + passFile, '--encoding=UTF8', '--no-locale']);
    fs.appendFileSync(path.join(data, 'postgresql.conf'), "\nunix_socket_directories = ''\n");
  } finally {
    fs.unlinkSync(passFile);
  }
}

function isRunning() {
  return spawnSync(pg('pg_ctl'), ['-D', data, 'status'], { stdio: 'ignore', windowsHide: true }).status === 0;
}

function startPostgres() {
  if (isRunning()) return false;
  run(pg('pg_ctl'), ['-D', data, '-l', path.join(runtime, 'postgres.log'), '-w', '-t', '30',
    '-o', `-h 127.0.0.1 -p ${databasePort}`, 'start']);
  return true;
}

function stopPostgres() {
  if (isRunning()) run(pg('pg_ctl'), ['-D', data, '-w', '-t', '30', '-m', 'fast', 'stop']);
}

function adminSql(credentials, sql) {
  // Do not inherit connection settings used by unrelated PostgreSQL installations.
  const env = { ...process.env };
  for (const key of Object.keys(env)) if (/^PG/i.test(key)) delete env[key];
  env.PGPASSWORD = credentials.bootstrap;
  return run(pg('psql'), ['-X', '-qAtw', '-v', 'ON_ERROR_STOP=1',
    '-h', '127.0.0.1', '-p', String(databasePort), '-U', bootstrapRole, '-d', 'postgres'], {
    env, input: sql, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe']
  }).trim();
}

function ensureDatabase(credentials, database) {
  // Names are constants and the generated password is constrained to lowercase hex.
  if (adminSql(credentials, `SELECT 1 FROM pg_roles WHERE rolname = '${applicationRole}';`) !== '1') {
    adminSql(credentials, `CREATE ROLE ${applicationRole} LOGIN PASSWORD '${credentials.database}';`);
  }
  if (adminSql(credentials, `SELECT 1 FROM pg_database WHERE datname = '${database}';`) !== '1') {
    adminSql(credentials, `CREATE DATABASE ${database} OWNER ${applicationRole};`);
  }
}

function applicationEnv(credentials, database) {
  const testing = database === testDb;
  const url = new URL(`postgresql://127.0.0.1:${databasePort}/${database}`);
  url.username = applicationRole;
  url.password = credentials.database;
  url.searchParams.set('schema', 'mclog');
  return {
    ...process.env,
    DATABASE_URL: url.toString(),
    NODE_ENV: testing ? 'test' : 'development',
    SESSION_SECRET: credentials.session,
    DB_CONNECTION_LIMIT: testing ? '10' : '6',
    PORT: String(appPort),
    SERVE_STATIC_FRONTEND: testing ? 'false' : 'true',
    CORS_ORIGIN: `http://127.0.0.1:${appPort}`,
    STORAGE_DIR: testing ? 'storage/attachments-test' : 'storage/attachments'
  };
}

function migrate(env) {
  run(process.execPath, [prisma, 'migrate', 'deploy', '--schema', schema], { env });
}

async function serve(env) {
  const child = spawn(process.execPath, ['backend/src/server.js'], { cwd: root, env, stdio: 'inherit', windowsHide: true });
  const forwardSignal = () => { if (child.exitCode === null) child.kill('SIGTERM'); };
  process.on('SIGINT', forwardSignal);
  process.on('SIGTERM', forwardSignal);
  try {
    await new Promise((resolve, reject) => {
      child.once('error', reject);
      child.once('exit', (code, signal) => {
        if (code === 0 || signal === 'SIGTERM' || signal === 'SIGINT') resolve();
        else reject(new Error(`O servidor local terminou com código ${code}.`));
      });
    });
  } finally {
    process.off('SIGINT', forwardSignal);
    process.off('SIGTERM', forwardSignal);
  }
}

async function main(command) {
  if (!['setup', 'dev', 'test', 'stop'].includes(command)) throw new Error('Use setup, dev, test ou stop.');
  if (appPort === databasePort) throw new Error('Escolha portas diferentes para a aplicação e o banco.');
  bin = postgresBin();
  if (command === 'stop') return stopPostgres();
  if (!fs.existsSync(prisma)) throw new Error('Execute npm install primeiro.');
  if (command === 'dev' && !fs.existsSync(path.join(root, 'frontend/dist/index.html'))) {
    throw new Error('Execute npm run setup primeiro.');
  }
  const version = spawnSync(pg('pg_ctl'), ['--version'], { stdio: 'ignore', windowsHide: true });
  if (version.status !== 0) throw new Error('Instale o PostgreSQL 18 e configure MCLOG_PG_BIN ou PATH.');
  const credentials = loadCredentials();
  initialize(credentials);
  const startedHere = startPostgres();
  try {
    const database = command === 'test' ? testDb : demoDb;
    const env = applicationEnv(credentials, database);
    if (command === 'dev') return await serve(env);
    ensureDatabase(credentials, database);
    migrate(env);
    if (command === 'test') {
      run(process.execPath, ['--test', 'backend/tests/integration/workflows.test.js'], { env });
    } else {
      run(process.execPath, ['backend/prisma/seed-base.js'], { env });
      run(process.execPath, [path.join(root, 'node_modules/vite/bin/vite.js'), 'build'], {
        cwd: path.join(root, 'frontend'), env: { ...process.env, NODE_ENV: 'production' }
      });
      console.log(`Tudo pronto. Execute npm run dev e acesse http://127.0.0.1:${appPort}.`);
    }
  } finally {
    if (startedHere) stopPostgres();
  }
}

main(process.argv[2]).catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
