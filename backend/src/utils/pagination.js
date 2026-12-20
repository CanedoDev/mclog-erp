const { z } = require('zod');

function integerQuery(schema) {
  return z.preprocess(
    value => typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value,
    schema
  );
}

module.exports = z.object({
  page: integerQuery(z.number().int().safe().min(1)).default(1),
  limit: integerQuery(z.number().int().safe().min(1)).default(20).transform(limit => Math.min(limit, 100))
}).refine(({ page, limit }) => (page - 1) * limit <= 2_147_483_647, {
  path: ['page'],
  message: 'Página fora do intervalo permitido.'
});
