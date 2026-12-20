const { Router } = require('express');
const attachmentController = require('../controllers/attachmentController');
const { requireAdmin } = require('../middlewares/auth');

const router = Router();
router.use(requireAdmin);

router.get('/', attachmentController.list);
router.post('/upload', attachmentController.limitUploads, attachmentController.getUploadMiddleware(), attachmentController.uploadFile);
router.get('/:id/download', attachmentController.downloadFile);
router.delete('/:id', attachmentController.deleteFile);

module.exports = router;
