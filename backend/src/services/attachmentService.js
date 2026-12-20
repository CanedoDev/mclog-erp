const prisma = require('../config/prisma');
const path = require('path');
const { readFile } = require('node:fs/promises');
const crypto = require('crypto');
const env = require('../config/env');
const { owned, failure, auditedTransaction } = require('../utils/transaction');
const { byType } = require('../utils/attachmentTargets');
const inspectAttachment = require('../utils/attachmentInspection');

const metadata = {
  id: true, title: true, docType: true, fileName: true, entityType: true, entityId: true,
  fileSize: true, mimeType: true, createdAt: true, uploadedById: true, inspectedAt: true
};

async function verifyLink(tx, organizationId, { entityType, entityId }) {
  const target = byType.get(entityType);
  if (!target || !entityId) throw failure('Vínculo de documento inválido.');
  const scope = target.scope ? target.scope(organizationId) : { organizationId };
  await owned(tx, target.model, entityId, organizationId, scope);
  return target.types;
}

function fileNameFor(originalName, extension) {
  const base = path.win32.basename(originalName).replace(/[\p{Cc}\p{Cf}]/gu, '').replace(/[<>:"|?*]/g, '_').trim();
  const name = path.win32.parse(base).name.replace(/^[. ]+|[. ]+$/g, '') || 'documento';
  return `${name.slice(0, 195).toWellFormed()}${extension}`;
}

async function findAttachment(tx, organizationId, id, select) {
  const attachment = await tx.attachment.findFirst({ where: { id, organizationId }, select });
  if (!attachment) throw failure('Arquivo não encontrado.', 404);
  await verifyLink(tx, organizationId, attachment);
  return attachment;
}

class AttachmentService {
  async recordAttachment({ organizationId, id: userId }, { entityType, entityId, title, docType, originalName, tempPath }) {
    const [canonicalType] = await verifyLink(prisma, organizationId, { entityType, entityId });
    const contents = await readFile(tempPath);
    if (contents.length > env.ATTACHMENT_MAX_FILE_MB * 1024 * 1024) {
      throw Object.assign(failure('Arquivo excede o limite configurado.', 413), { code: 'LIMIT_FILE_SIZE' });
    }
    const { mimeType, extension } = inspectAttachment(contents);
    const fileName = fileNameFor(originalName, extension);
    return auditedTransaction(organizationId, tx => tx.attachment.create({
      data: {
        organizationId, entityType: canonicalType, entityId, title: title || fileName, docType, fileName,
        storedPath: `${crypto.randomUUID()}${extension}`, fileSize: contents.length, mimeType,
        uploadedById: userId, inspectedAt: new Date(), blob: { create: { contents } }
      },
      select: metadata
    }));
  }

  async getAttachmentFile(organizationId, attachmentId) {
    const attachment = await findAttachment(prisma, organizationId, attachmentId, { ...metadata, blob: true });
    if (!attachment.blob) throw failure('Arquivo não encontrado.', 404);
    const contents = Buffer.from(attachment.blob.contents);
    const { extension } = inspectAttachment(contents);
    return { fileName: fileNameFor(attachment.fileName, extension), contents };
  }

  async listAttachments(organizationId, { entityType, entityId }) {
    const types = await verifyLink(prisma, organizationId, { entityType, entityId });
    return prisma.attachment.findMany({
      where: { organizationId, entityType: { in: types }, entityId },
      orderBy: { createdAt: 'desc' },
      select: metadata
    });
  }

  async deleteAttachment(organizationId, id) {
    return auditedTransaction(organizationId, async tx => {
      await findAttachment(tx, organizationId, id, { entityType: true, entityId: true });
      await tx.attachment.delete({ where: { id, organizationId } });
    });
  }
}

module.exports = new AttachmentService();
