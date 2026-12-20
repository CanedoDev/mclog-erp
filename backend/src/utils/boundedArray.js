const { z } = require('zod');

module.exports = function boundedArray(schema, max) {
  // Rejeite a coleção antes de percorrer seus elementos.
  return z.custom(value => !Array.isArray(value) || value.length <= max, {
    message: `Informe no máximo ${max} itens.`
  }).pipe(schema.max(max));
};
