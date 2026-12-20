const { ZodError } = require('zod');
const { MulterError } = require('multer');
const env = require('../config/env');

/**
 * Standard structured error handler
 */
function errorHandler(err, req, res, next) {
  const requestId = req.requestId || require('crypto').randomUUID();

  if (err.statusCode === 401) return res.status(401).json({ error: { code: err.code || 'UNAUTHORIZED', message: 'Credenciais inválidas ou sessão expirada.', requestId } });
  if (['P1000','P1001','P1002','P2024','P2037','P2021','P2022','ECONNREFUSED','ER_ACCESS_DENIED_ERROR'].includes(err.code)) {
    return res.status(503).json({ error: { code: 'DATABASE_UNAVAILABLE', message: 'Banco de dados indisponível ou não preparado.', requestId } });
  }
  if (err.code === 'P2002') return res.status(409).json({ error: { code: 'DUPLICATE_RECORD', message: 'Já existe um registro com esses dados.', requestId } });
  if (err.code === 'P2025') return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Recurso não encontrado.', requestId } });
  if (err.code === 'P2003') return res.status(409).json({ error: { code: 'CONFLICT', message: 'A operação conflita com um registro relacionado.', requestId } });
  if (err.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).json({ error: { code: err.code, message: `Arquivo excede o limite de ${env.ATTACHMENT_MAX_FILE_MB} MB.`, requestId } });
  }
  if (err instanceof MulterError) {
    return res.status(400).json({ error: { code: err.code, message: 'O formulário de upload excede o limite de campos ou arquivos.', requestId } });
  }
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: { code: 'INVALID_JSON', message: 'JSON inválido.', requestId } });

  // Handle Zod validation errors
  if (err instanceof ZodError) {
    return res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Dados de entrada inválidos.',
        details: err.issues.map(i => ({
          field: i.path.join('.'),
          message: i.message
        })),
        requestId
      }
    });
  }

  // Handle Conflict (Optimistic lock or duplicate)
  if (err.statusCode === 409 || err.code === 'CONFLICT') {
    return res.status(409).json({
      error: {
        code: 'CONFLICT',
        message: err.message || 'Registro foi alterado por outro usuário ou chave duplicada.',
        details: err.details || null,
        requestId
      }
    });
  }

  // Handle Business Rule / Bad Request errors
  if (err.statusCode === 400 || err.code === 'BUSINESS_RULE_ERROR') {
    return res.status(400).json({
      error: {
        code: err.code || 'BUSINESS_RULE_ERROR',
        message: err.message,
        details: err.details || null,
        requestId
      }
    });
  }

  // Handle Forbidden / Unauthorized
  if (err.statusCode === 403 || err.code === 'FORBIDDEN') {
    return res.status(403).json({
      error: {
        code: 'FORBIDDEN',
        message: err.message || 'Acesso negado.',
        details: null,
        requestId
      }
    });
  }

  if (err.statusCode === 404 || err.code === 'NOT_FOUND') {
    return res.status(404).json({
      error: {
        code: 'NOT_FOUND',
        message: err.message || 'Recurso não encontrado.',
        details: null,
        requestId
      }
    });
  }

  // Generic 500 server error
  console.error(`[ERROR] [${requestId}] ${err.code || err.name || 'INTERNAL_SERVER_ERROR'}`);

  res.status(500).json({
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      message: 'Ocorreu um erro interno no processamento da solicitação.',
      details: null,
      requestId
    }
  });
}

module.exports = errorHandler;
