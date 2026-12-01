import { Router, Response } from 'express';
import { getDb } from '../database';
import { authenticate } from '../middleware/auth';

const router = Router();
router.use(authenticate);

router.get('/', (req, res: Response) => {
  const db = getDb();
  const { from, to, station_id, worker_id, shift_id } = req.query as any;

  let where = 'WHERE 1=1';
  const params: any[] = [];
  if (from) { where += ' AND entry_date >= ?'; params.push(from); }
  if (to) { where += ' AND entry_date <= ?'; params.push(to); }
  if (station_id) { where += ' AND station_id = ?'; params.push(station_id); }
  if (worker_id) { where += ' AND worker_id = ?'; params.push(worker_id); }
  if (shift_id) { where += ' AND shift_id = ?'; params.push(shift_id); }

  // Aggregate production metrics
  const prodSummary = db.prepare(`
    SELECT
      COUNT(*) as total_entries,
      SUM(produced_quantity) as total_produced,
      SUM(good_quantity) as total_good,
      SUM(rejected_quantity) as total_rejected,
      SUM(rework_quantity) as total_rework,
      SUM(planned_quantity) as total_planned,
      SUM(downtime_minutes) as total_downtime,
      COUNT(DISTINCT worker_id) as worker_count,
      COUNT(DISTINCT station_id) as station_count,
      COUNT(DISTINCT entry_date) as day_count,
      COUNT(DISTINCT shift_id) as shift_count
    FROM production_entries ${where}
  `).get(...params) as any;

  // Per-station summary
  const stationSummary = db.prepare(`
    SELECT pe.station_id, s.name as station_name, s.code as station_code,
      s.daily_target, s.hourly_target, s.takt_time_seconds,
      SUM(pe.produced_quantity) as total_produced,
      SUM(pe.good_quantity) as total_good,
      SUM(pe.rejected_quantity) as total_rejected,
      SUM(pe.rework_quantity) as total_rework,
      SUM(pe.planned_quantity) as total_planned,
      COUNT(*) as hour_count
    FROM production_entries pe
    JOIN stations s ON s.id = pe.station_id
    ${where}
    GROUP BY pe.station_id ORDER BY total_produced DESC
  `).all(...params);

  // Per-worker summary (non-ranking: sorted by name)
  const workerSummary = db.prepare(`
    SELECT pe.worker_id, w.full_name as worker_name, w.employee_id,
      SUM(pe.produced_quantity) as total_produced,
      SUM(pe.good_quantity) as total_good,
      SUM(pe.rejected_quantity) as total_rejected,
      SUM(pe.rework_quantity) as total_rework,
      COUNT(*) as hour_count
    FROM production_entries pe
    JOIN workers w ON w.id = pe.worker_id
    ${where}
    GROUP BY pe.worker_id ORDER BY w.full_name
  `).all(...params);

  // Hourly trend for selected period
  const hourlyTrend = db.prepare(`
    SELECT hour_slot,
      SUM(produced_quantity) as total_produced,
      SUM(good_quantity) as total_good,
      SUM(rejected_quantity) as total_rejected,
      COUNT(*) as entry_count
    FROM production_entries ${where}
    GROUP BY hour_slot ORDER BY hour_slot
  `).all(...params);

  // Daily trend
  const dailyTrend = db.prepare(`
    SELECT entry_date,
      SUM(produced_quantity) as total_produced,
      SUM(good_quantity) as total_good,
      SUM(rejected_quantity) as total_rejected,
      SUM(planned_quantity) as total_planned
    FROM production_entries ${where}
    GROUP BY entry_date ORDER BY entry_date
  `).all(...params);

  // Quality summary
  const qualWhere = where.replace(/pe\./g, '').replace(/pe \./g, '');
  const qualSummary = db.prepare(`
    SELECT operation_type,
      SUM(inspected_quantity) as total_inspected,
      SUM(rejected_quantity) as total_rejected,
      SUM(rework_quantity) as total_rework
    FROM quality_defects ${qualWhere}
    GROUP BY operation_type
  `).all(...params);

  // Alerts
  const alerts: any[] = [];
  if (prodSummary) {
    const defectRate = prodSummary.total_produced > 0 ? prodSummary.total_rejected / prodSummary.total_produced : 0;
    if (defectRate > 0.05) alerts.push({ type: 'warning', message: `Taux de défaut élevé: ${(defectRate * 100).toFixed(1)}%` });

    const reworkRate = prodSummary.total_produced > 0 ? prodSummary.total_rework / prodSummary.total_produced : 0;
    if (reworkRate > 0.05) alerts.push({ type: 'warning', message: `Taux de retouche élevé: ${(reworkRate * 100).toFixed(1)}%` });

    if (prodSummary.total_planned && prodSummary.total_produced) {
      const attainment = prodSummary.total_produced / prodSummary.total_planned;
      if (attainment < 0.9) alerts.push({ type: 'danger', message: `Attente production faible: ${(attainment * 100).toFixed(1)}%` });
    }
  }

  // Calculate KPIs
  const kpis: Record<string, any> = {};
  if (prodSummary && prodSummary.total_produced > 0) {
    kpis.quality_rate = prodSummary.total_good / prodSummary.total_produced;
    kpis.defect_rate = prodSummary.total_rejected / prodSummary.total_produced;
    kpis.rework_rate = prodSummary.total_rework / prodSummary.total_produced;
    if (prodSummary.total_planned) {
      kpis.production_attainment = prodSummary.total_produced / prodSummary.total_planned;
    }
    if (prodSummary.hour_count) {
      kpis.avg_hourly_production = prodSummary.total_produced / prodSummary.total_entries;
    }
    kpis.productivity_good_per_hour = prodSummary.hour_count > 0 ? prodSummary.total_good / prodSummary.total_entries : null;
  }

  // Takt time and cycle time from station config (not invented)
  const stationWithTakt = db.prepare('SELECT takt_time_seconds FROM stations WHERE takt_time_seconds IS NOT NULL LIMIT 1').get() as any;
  if (stationWithTakt) {
    kpis.takt_time_seconds = stationWithTakt.takt_time_seconds;
    kpis.takt_time_source = 'config';
  }

  res.json({
    summary: prodSummary,
    stationSummary,
    workerSummary,
    hourlyTrend,
    dailyTrend,
    qualitySummary: qualSummary,
    kpis,
    alerts
  });
});

export default router;
