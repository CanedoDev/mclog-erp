const crypto = require('crypto');
// Contagens diminuem após exclusões e não são únicas entre empresas.
module.exports = prefix => `${prefix}-${new Date().getFullYear()}-${crypto.randomBytes(8).toString('hex').toUpperCase()}`;
