const { z } = require('zod');

module.exports = z.string().max(500).url().refine(
  value => /^https:\/\//i.test(value),
  'Informe um endereço HTTPS para o comprovante.'
);
