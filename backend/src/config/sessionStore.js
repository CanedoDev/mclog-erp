const session = require('express-session');
const prisma = require('./prisma');
const { authenticatedMaxAge, anonymousMaxAge } = require('./sessionPolicy');

function expiry(value) {
  return Math.floor(new Date(value.cookie.expires || Date.now() + anonymousMaxAge).getTime() / 1000);
}

class PrismaSessionStore extends session.Store {
  get(id, callback) {
    prisma.session.findUnique({ where: { session_id: id } }).then(row => {
      if (!row || row.expires <= Math.floor(Date.now() / 1000)) return null;
      const value = JSON.parse(row.data);
      const maxAge = value?.userId ? authenticatedMaxAge : anonymousMaxAge;
      return value?.cookie?.originalMaxAge <= maxAge ? value : null;
    }).then(value => callback(null, value), callback);
  }

  set(id, value, callback) {
    const expires = expiry(value);
    const data = JSON.stringify(value);
    prisma.session.upsert({
      where: { session_id: id }, create: { session_id: id, expires, data }, update: { expires, data }
    }).then(() => callback(), callback);
  }

  touch(id, value, callback) {
    const expires = expiry(value);
    const now = Math.floor(Date.now() / 1000);
    prisma.session.updateMany({
      where: { session_id: id, expires: { gt: now, lt: expires } },
      data: { expires }
    }).then(() => callback(), callback);
  }

  destroy(id, callback) {
    prisma.session.deleteMany({ where: { session_id: id } }).then(() => callback(), callback);
  }
}

module.exports = () => new PrismaSessionStore();
