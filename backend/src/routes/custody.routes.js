const { Router } = require('express');
const custodyController = require('../controllers/custodyController');
const { requireAdmin } = require('../middlewares/auth');

const router = Router();
router.use(requireAdmin);

router.get('/locations', custodyController.listLocations);
router.post('/locations', custodyController.createLocation);
router.get('/inventory', custodyController.listInventory);
router.get('/movements', custodyController.listMovements);
router.post('/receive', custodyController.receiveCargo);
router.patch('/items/:itemId/transfer', custodyController.transfer);
router.post('/items/:itemId/dispatch', custodyController.dispatch);
router.post('/items/:itemId/adjust', custodyController.adjust);

module.exports = router;
