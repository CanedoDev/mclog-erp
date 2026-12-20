const multer = require('multer');
const os = require('os');
const fs = require('fs');
const { Readable } = require('node:stream');
const { pipeline } = require('node:stream/promises');
const { z } = require('zod');
const env = require('../config/env');
const attachmentService = require('../services/attachmentService');
const { attachmentTypes } = require('../utils/attachmentTargets');
const { reserveAttachmentUpload } = require('../middlewares/requestQuota');

const entityTypeSchema = z.string().trim().max(30).toUpperCase().pipe(z.enum(attachmentTypes));
const idSchema = z.string().uuid();
const attachmentQuerySchema = z.object({
  entityType: entityTypeSchema,
  entityId: idSchema
});
const attachmentSchema = attachmentQuerySchema.extend({
  title: z.string().trim().max(200).optional(),
  docType: z.enum(['NFE', 'CTE_MDFE', 'CONTRATO', 'COMPROVANTE', 'OUTRO']).default('OUTRO')
}).strict();

const upload = multer({
  dest: os.tmpdir(),
  limits: {
    fileSize: env.ATTACHMENT_MAX_FILE_MB * 1024 * 1024,
    files: 1, fields: 4, fieldNameSize: 32, fieldSize: 1024, parts: 6
  }
});

function* fileChunks(contents) {
  const chunkSize = 64 * 1024;
  for (let offset = 0; offset < contents.length; offset += chunkSize) {
    yield contents.subarray(offset, offset + chunkSize);
  }
}

function invalidMultipart() {
  return Object.assign(new Error('Envie um formulário multipart válido.'), { statusCode: 400, code: 'INVALID_MULTIPART' });
}

class AttachmentController {
  getUploadMiddleware() {
    const receive = upload.single('file');
    return (req, res, next) => {
      if (!req.is('multipart/form-data')) return next(invalidMultipart());
      return receive(req, res, error => next(error && !error.code ? invalidMultipart() : error));
    };
  }

  async limitUploads(req, res, next) {
    try {
      if (await reserveAttachmentUpload(req.user.organizationId, req.user.id)) return next();
      return res.set('Retry-After', '60').status(429).json({
        error: { code: 'ATTACHMENT_RATE_LIMIT', message: 'Limite de uploads atingido. Tente novamente em um minuto.', requestId: req.requestId }
      });
    } catch (error) { next(error); }
  }

  async uploadFile(req, res, next) {
    try {
      if (!req.file) {
        return res.status(400).json({
          error: { code: 'FILE_REQUIRED', message: 'Nenhum arquivo enviado.' }
        });
      }

      const data = attachmentSchema.parse(req.body);
      const attachment = await attachmentService.recordAttachment(req.user, {
        ...data,
        originalName: req.file.originalname,
        tempPath: req.file.path
      });

      res.status(201).json(attachment);
    } catch (err) {
      next(err);
    } finally {
      if (req.file?.path) await fs.promises.rm(req.file.path, { force: true }).catch(() => {});
    }
  }

  async downloadFile(req, res, next) {
    try {
      const { fileName, contents } = await attachmentService.getAttachmentFile(
        req.user.organizationId,
        idSchema.parse(req.params.id)
      );

      res.attachment(fileName).type('application/octet-stream');
      if (req.method === 'HEAD') return res.set('Content-Length', String(contents.length)).end();
      await pipeline(Readable.from(fileChunks(contents)), res);
    } catch (err) {
      if (!res.destroyed) next(err);
    }
  }

  async list(req, res, next) {
    try {
      const query = attachmentQuerySchema.parse(req.query);
      const list = await attachmentService.listAttachments(req.user.organizationId, query);
      res.json(list);
    } catch (err) {
      next(err);
    }
  }

  async deleteFile(req, res, next) {
    try {
      await attachmentService.deleteAttachment(req.user.organizationId, idSchema.parse(req.params.id));
      res.sendStatus(204);
    } catch (error) { next(error); }
  }
}

module.exports = new AttachmentController();
