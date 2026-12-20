const { Router } = require('express');
const fleetController = require('../controllers/fleetController');
const { requireAdmin } = require('../middlewares/auth');

const router = Router();
router.use(requireAdmin);

router.get('/vehicles', fleetController.listVehicles);
router.post('/vehicles', fleetController.createVehicle);
router.get('/drivers', fleetController.listDrivers);
router.post('/drivers', fleetController.createDriver);
router.get('/conflicts', fleetController.checkConflicts);

module.exports = router;
