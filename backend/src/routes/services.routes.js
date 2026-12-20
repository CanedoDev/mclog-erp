const { Router } = require('express');
const servicesController = require('../controllers/servicesController');
const { requireAdmin } = require('../middlewares/auth');

const router = Router();
router.use(requireAdmin);

router.get('/', servicesController.list);
router.get('/:id', servicesController.getById);

module.exports = router;
