const { Router } = require('express');
const clientController = require('../controllers/clientController');
const { requireAdmin } = require('../middlewares/auth');

const router = Router();

router.use(requireAdmin);

router.get('/', clientController.list);
router.post('/', clientController.create);
router.get('/:id', clientController.getById);
router.patch('/:id', clientController.update);

module.exports = router;
