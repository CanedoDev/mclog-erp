const { Router } = require('express');
const orderController = require('../controllers/orderController');
const { requireAdmin } = require('../middlewares/auth');

const router = Router();
router.use(requireAdmin);

router.get('/', orderController.list);
router.post('/', orderController.create);
router.get('/:id', orderController.getById);
router.patch('/:id/status', orderController.updateStatus);

module.exports = router;
