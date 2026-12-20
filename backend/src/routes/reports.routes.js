const { Router } = require('express');
const { z } = require('zod');
const reportController = require('../controllers/reportController');
const { requireAdmin } = require('../middlewares/auth');

const router = Router();
router.use('/manual-indicators', require('./manualIndicators.routes'));
router.use(requireAdmin);

const management = require('../services/managementReportService');
const goalId = z.string().uuid();
router.get('/management', async (req, res, next) => {
  try { res.json(await management.getReport(req.user.organizationId, req.query)); } catch (error) { next(error); }
});
router.get('/goals', async (req, res, next) => {
  try { res.json(await management.listGoals(req.user.organizationId)); } catch (error) { next(error); }
});
router.post('/goals', async (req, res, next) => {
  try { res.status(201).json(await management.saveGoal(req.user, req.body)); } catch (error) { next(error); }
});
router.put('/goals/:id', async (req, res, next) => {
  try { res.json(await management.saveGoal(req.user, req.body, goalId.parse(req.params.id))); } catch (error) { next(error); }
});
router.delete('/goals/:id', async (req, res, next) => {
  try { await management.deleteGoal(req.user.organizationId, goalId.parse(req.params.id)); res.sendStatus(204); } catch (error) { next(error); }
});

router.get('/dashboard', reportController.getDashboard);
router.get('/service-lines', reportController.getServiceLines);
router.get('/fleet', reportController.getFleetMetrics);

module.exports = router;
