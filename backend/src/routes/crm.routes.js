const { Router } = require('express');
const crmController = require('../controllers/crmController');
const { requireAdmin } = require('../middlewares/auth');

const router = Router();
router.use(requireAdmin);

router.get('/opportunities', crmController.listOpportunities);
router.post('/opportunities', crmController.createOpportunity);
router.patch('/opportunities/:id/stage', crmController.updateStage);
router.post('/opportunities/:id/activities', crmController.addActivity);

module.exports = router;
