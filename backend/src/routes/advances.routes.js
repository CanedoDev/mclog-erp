const { Router } = require('express');
const advancesController = require('../controllers/advancesController');
const { requireAdmin } = require('../middlewares/auth');

const router = Router();
router.use(requireAdmin);

router.post('/grant', advancesController.grantAdvance);
router.post('/expense-claim', advancesController.submitExpense);
router.post('/fueling', advancesController.recordFueling);
router.post('/trips/:tripId/closeout', advancesController.closeoutSettlement);

module.exports = router;
