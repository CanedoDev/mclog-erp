const { Router } = require('express');
const consultingController = require('../controllers/consultingController');
const { requireAdmin } = require('../middlewares/auth');

const router = Router();
router.use(requireAdmin);

router.post('/projects/:projectId/findings', consultingController.addFinding);
router.post('/findings/:findingId/actions', consultingController.addAction);
router.patch('/actions/:actionId', consultingController.updateAction);
router.post('/projects/:projectId/measurements', consultingController.addMeasurement);
router.patch('/projects/:projectId/progress', consultingController.updateProgress);

module.exports = router;
