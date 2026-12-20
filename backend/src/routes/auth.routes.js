const { Router } = require('express');
const authController = require('../controllers/authController');
const { requireAuth, requireAdmin } = require('../middlewares/auth');
const csrfProtection = require('../middlewares/csrf');

const router = Router();

router.post('/login', csrfProtection, authController.login);
router.post('/logout', requireAuth, csrfProtection, authController.logout);
router.get('/me', requireAdmin, authController.me);

module.exports = router;
