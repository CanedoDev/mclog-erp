const SERVICE_TYPES = ['TRANSPORT', 'CONSULTING'];

function normalizeServiceType(type) {
  return ['HANDLING', 'MANUSEIO', 'MIXED', 'MISTO'].includes(type) ? 'TRANSPORT' : type;
}

module.exports = { SERVICE_TYPES, normalizeServiceType };
