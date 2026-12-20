const { Router } = require('express');
const securityController = require('../controllers/securityController');
const { requireAdmin } = require('../middlewares/auth');

const router = Router();
router.use(requireAdmin);

router.get('/governance', securityController.getGovernance);
router.get('/audit-logs', securityController.listAuditLogs);
router.get('/sessions', securityController.listSessions);
router.post('/sessions/revoke-others', securityController.revokeOtherSessions);
router.post('/lgpd/portability', securityController.exportPortability);
router.post('/lgpd/anonymize', securityController.anonymizeSubject);
router.get('/database-export', (req, res) => res.sendStatus(404));

module.exports = router;
