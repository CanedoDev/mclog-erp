const env = require('./env');

const cookieOptions = { path: '/', httpOnly: true, secure: env.NODE_ENV === 'production', sameSite: 'lax' };
const authenticatedMaxAge = 8 * 60 * 60 * 1000;
const anonymousMaxAge = 10 * 60 * 1000;

module.exports = { cookieOptions, authenticatedMaxAge, anonymousMaxAge };
