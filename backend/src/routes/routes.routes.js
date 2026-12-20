const { Router } = require('express');
const routeController = require('../controllers/routeController');
const { requireAdmin } = require('../middlewares/auth');

const router = Router();
router.use(requireAdmin);

router.get('/templates', routeController.listTemplates);
router.post('/templates', routeController.createTemplate);
router.get('/templates/:id/csv', routeController.exportCsv);

router.get('/stations', routeController.listStations);
router.post('/stations', routeController.createStation);
router.post('/stations/:stationId/prices', routeController.recordPrice);
router.post('/stations/:stationId/link-route', routeController.linkStationToRoute);
router.delete('/stations/:stationId', routeController.deleteStation);

router.post('/fuel-economy-compare', routeController.compareEconomy);

module.exports = router;
