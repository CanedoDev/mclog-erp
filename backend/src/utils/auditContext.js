const { AsyncLocalStorage } = require('node:async_hooks');

const auditContext = new AsyncLocalStorage();

module.exports = auditContext;
