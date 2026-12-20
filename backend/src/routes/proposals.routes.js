const { Router } = require('express');
const proposalController = require('../controllers/proposalController');
const { requireAdmin } = require('../middlewares/auth');

const router = Router();
router.use(requireAdmin);

router.get('/', proposalController.list);
router.post('/', proposalController.create);
router.get('/:id', proposalController.getById);
router.post('/:id/revise', proposalController.revise);
router.post('/:id/accept-and-convert', proposalController.acceptAndConvert);

module.exports = router;
