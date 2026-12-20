const bcrypt = require('bcryptjs');
const prisma = require('../config/prisma');

const dummyHash = bcrypt.hashSync(require('node:crypto').randomBytes(24).toString('base64url'), 10);

class AuthService {
  async login({ username, password }) {
    const user = await prisma.user.findFirst({
      where: {
        OR: [
          { username },
          { email: username }
        ],
        active: true,
        role: 'ADMIN'
      },
      include: {
        organization: true
      }
    });

    const validPassword = await bcrypt.compare(password, user?.passwordHash ?? dummyHash);
    if (!user || !validPassword) {
      const err = new Error('Credenciais inválidas.');
      err.statusCode = 401;
      err.code = 'INVALID_CREDENTIALS';
      throw err;
    }

    return {
      id: user.id,
      username: user.username,
      name: user.name,
      email: user.email,
      role: user.role,
      organizationId: user.organizationId,
      organizationName: user.organization.name,
      sessionVersion: user.updatedAt.toISOString()
    };
  }

  async getSessionContext(userId) {
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, username: true, name: true, role: true, organizationId: true, active: true, updatedAt: true } });
    return user ? { ...user, sessionVersion: user.updatedAt.toISOString() } : null;
  }

  async getCurrentUser(userId) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        username: true,
        name: true,
        email: true,
        role: true,
        organizationId: true,
        organization: {
          select: {
            id: true,
            name: true,
            taxId: true
          }
        }
      }
    });

    if (!user) {
      const err = new Error('Usuário não encontrado.');
      err.statusCode = 404;
      throw err;
    }

    return user;
  }
}

module.exports = new AuthService();
