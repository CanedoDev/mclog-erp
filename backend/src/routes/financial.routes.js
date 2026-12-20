const { Router } = require('express');
const financialController = require('../controllers/financialController');
const { requireAdmin } = require('../middlewares/auth');

const router = Router();
router.use(requireAdmin);

router.get('/accounts', financialController.listAccounts);
router.post('/accounts', financialController.createAccount);
router.post('/accounts/transfer', financialController.transfer);

router.get('/titles', financialController.listTitles);
router.post('/titles', financialController.createTitle);
router.post('/titles/:id/settle', financialController.settle);

router.get('/economic-entries', financialController.listEconomicEntries);
router.post('/economic-entries', financialController.createEconomicEntry);
router.get('/trips/:tripId/economic-result', financialController.getEconomicResult);

module.exports = router;
