const { Router } = require('express');
const tripController = require('../controllers/tripController');
const { requireAdmin } = require('../middlewares/auth');

const router = Router();
router.use(requireAdmin);

router.get('/', tripController.list);
router.post('/', tripController.create);
router.get('/:id', tripController.getById);
router.post('/:id/allocations', tripController.allocateOrder);
router.get('/:id/capacity-check', tripController.checkCapacity);
router.patch('/:id/status', tripController.updateStatus);
router.get('/:id/pdf', tripController.downloadPdf);

module.exports = router;
