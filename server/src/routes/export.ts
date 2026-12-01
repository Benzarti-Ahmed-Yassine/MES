import { Router, Response } from 'express';
import { getDb } from '../database';
import { authenticate, AuthRequest, requireRole } from '../middleware/auth';
import ExcelJS from 'exceljs';
import { renderGroupedBarChart, renderParetoChart } from '../chartRenderer';

const router = Router();
router.use(authenticate);
router.use(requireRole('chef_atelier', 'responsable_atelier', 'admin'));

function buildWhere(query: Record<string, any>) {
  const conditions: string[] = [];
  const params: any[] = [];
  if (query.from) { conditions.push('entry_date >= ?'); params.push(query.from); }
  if (query.to) { conditions.push('entry_date <= ?'); params.push(query.to); }
  if (query.station_id) { conditions.push('station_id = ?'); params.push(query.station_id); }
  if (query.worker_id) { conditions.push('worker_id = ?'); params.push(query.worker_id); }
  if (query.shift_id) { conditions.push('shift_id = ?'); params.push(query.shift_id); }
  return { where: conditions.length ? 'WHERE ' + conditions.join(' AND ') : '', params };
}

router.get('/', async (req: AuthRequest, res: Response) => {
  const db = getDb();
  const q = req.query as any;
  const { where, params } = buildWhere(q);

  // ---- Fetch all data ----
  const prodEntries = db.prepare(`
    SELECT pe.entry_date as "Date", sh.name as "Équipe", pe.hour_slot as "Heure",
      s.code as "Code Poste", s.name as "Poste", w.employee_id as "Matricule",
      w.full_name as "Opérateur", po.order_number as "OF",
      pe.planned_quantity as "Qté Prévue", pe.produced_quantity as "Qté Produite",
      pe.good_quantity as "Qté Bonne", pe.rejected_quantity as "Qté Rejetée",
      pe.rework_quantity as "Qté Retouchée", pe.downtime_minutes as "Arrêt (min)",
      pe.remarks as "Remarques", pe.status as "Statut"
    FROM production_entries pe
    JOIN stations s ON s.id = pe.station_id
    JOIN workers w ON w.id = pe.worker_id
    JOIN shifts sh ON sh.id = pe.shift_id
    LEFT JOIN production_orders po ON po.id = pe.production_order_id
    ${where} ORDER BY pe.entry_date, pe.hour_slot
  `).all(...params) as any[];

  const dailySummary = db.prepare(`
    SELECT pe.entry_date as "Date", w.employee_id as "Matricule", w.full_name as "Opérateur",
      s.code as "Code Poste", s.name as "Poste", sh.name as "Équipe",
      COUNT(*) as "Heures Travaillées",
      SUM(pe.produced_quantity) as "Total Produit", SUM(pe.good_quantity) as "Total Bon",
      SUM(pe.rejected_quantity) as "Total Rejeté", SUM(pe.rework_quantity) as "Total Retouché",
      CASE WHEN s.daily_target > 0 THEN ROUND(CAST(SUM(pe.produced_quantity) AS FLOAT)/s.daily_target*100,1) ELSE NULL END as "Atteinement %"
    FROM production_entries pe
    JOIN workers w ON w.id = pe.worker_id
    JOIN stations s ON s.id = pe.station_id
    JOIN shifts sh ON sh.id = pe.shift_id
    ${where} GROUP BY pe.entry_date, pe.worker_id, pe.station_id ORDER BY pe.entry_date, w.full_name
  `).all(...params) as any[];

  const stationSummary = db.prepare(`
    SELECT s.code as "Code Poste", s.name as "Poste", s.operation_type as "Nature",
      s.daily_target as "Objectif/Jour", s.hourly_target as "Objectif/Heure",
      COUNT(DISTINCT pe.entry_date) as "Jours",
      SUM(pe.produced_quantity) as "Total Produit", SUM(pe.good_quantity) as "Total Bon",
      SUM(pe.rejected_quantity) as "Total Rejeté", SUM(pe.rework_quantity) as "Total Retouché"
    FROM production_entries pe
    JOIN stations s ON s.id = pe.station_id
    ${where} GROUP BY pe.station_id
    ORDER BY CASE WHEN s.code GLOB 'OP[0-9]*' THEN CAST(SUBSTR(s.code, 3) AS INTEGER) ELSE 9999 END, s.code
  `).all(...params) as any[];

  const qualWhere = where
    .replace('WHERE', 'AND')
    .replace('entry_date', 'qd.entry_date')
    .replace('station_id', 'qd.station_id')
    .replace('worker_id', 'qd.worker_id')
    .replace('shift_id', 'qd.shift_id');

  const qualityAll = db.prepare(`
    SELECT qd.entry_date as "Date", sh.name as "Équipe", qd.hour_slot as "Heure",
      s.code as "Code Poste", s.name as "Poste", qd.operation_type as "Opération",
      w.full_name as "Opérateur",
      dt.code as "Code Défaut", dt.name as "Type Défaut", po.order_number as "OF",
      qd.inspected_quantity as "Inspectés", qd.conforming_quantity as "Conformes",
      qd.rejected_quantity as "Rejetés", qd.rework_quantity as "Retouchés",
      qd.remarks as "Remarques"
    FROM quality_defects qd
    JOIN stations s ON s.id = qd.station_id
    LEFT JOIN workers w ON w.id = qd.worker_id
    JOIN defect_types dt ON dt.id = qd.defect_type_id
    LEFT JOIN shifts sh ON sh.id = qd.shift_id
    LEFT JOIN production_orders po ON po.id = qd.production_order_id
    WHERE 1=1 ${qualWhere}
    ORDER BY qd.entry_date, qd.hour_slot
  `).all(...params) as any[];

  const paretoRaw = db.prepare(`
    SELECT dt.code as "Code Défaut", dt.name as "Type Défaut", dt.operation_type as "Opération",
      SUM(qd.rejected_quantity) as "Total Rejetés", SUM(qd.rework_quantity) as "Total Retouchés",
      COUNT(*) as "Occurrences"
    FROM quality_defects qd
    JOIN defect_types dt ON dt.id = qd.defect_type_id
    WHERE 1=1 ${qualWhere}
    GROUP BY qd.defect_type_id ORDER BY "Total Rejetés" DESC
  `).all(...params) as any[];

  const totalParetoRej = paretoRaw.reduce((s, r) => s + (r['Total Rejetés'] || 0), 0);
  let paretoCumul = 0;
  const paretoData = paretoRaw.map(r => {
    paretoCumul += r['Total Rejetés'] || 0;
    return {
      ...r,
      "Cumul %": totalParetoRej > 0 ? Number(((paretoCumul / totalParetoRej) * 100).toFixed(1)) : 0
    };
  });

  // KPIs categorized according to the 5 checked industrial pillars (100% dynamic, zero hardcoded values)
  const kpiRaw = db.prepare(`
    SELECT
      SUM(produced_quantity) as produced, SUM(good_quantity) as good,
      SUM(rejected_quantity) as rejected, SUM(rework_quantity) as rework,
      SUM(planned_quantity) as planned, SUM(downtime_minutes) as downtime,
      COUNT(DISTINCT hour_slot) as hours_count, COUNT(*) as entries
    FROM production_entries ${where}
  `).get(...params) as any;

  const shiftsMeta = db.prepare(`SELECT start_time, end_time FROM shifts WHERE active=1`).all() as any[];
  const totalShiftSecs = shiftsMeta.reduce((sum, sh) => {
    if (!sh.start_time || !sh.end_time) return sum;
    const [shH, shM] = sh.start_time.split(':').map(Number);
    const [ehH, ehM] = sh.end_time.split(':').map(Number);
    let mins = (ehH * 60 + ehM) - (shH * 60 + shM);
    if (mins <= 0) mins += 24 * 60;
    return sum + mins * 60;
  }, 0);
  const netProdSecs = Math.max(0, totalShiftSecs - (kpiRaw?.downtime || 0) * 60);

  const stationsMeta = db.prepare(`SELECT daily_target, hourly_target, takt_time_seconds FROM stations WHERE active=1`).all() as any[];
  const takts = stationsMeta
    .map(s => {
      if (netProdSecs > 0 && s.daily_target > 0) return netProdSecs / s.daily_target;
      if (s.takt_time_seconds > 0) return s.takt_time_seconds;
      if (s.hourly_target > 0) return 3600 / s.hourly_target;
      return 0;
    })
    .filter(t => t > 0);
  const avgTakt = takts.length > 0 ? (takts.reduce((a, b) => a + b, 0) / takts.length).toFixed(1) : 'N/D';

  const safetyDaysRow = db.prepare("SELECT value FROM app_config WHERE key='safety_days'").get() as any;
  const safetyDaysVal = safetyDaysRow?.value ? safetyDaysRow.value : 'Non configuré';

  const kpis = kpiRaw && kpiRaw.produced > 0 ? [
    // 1. Workforce Efficiency [X]
    { "Pilier": "1. Workforce Efficiency [X]", "Indicateur": "Productivité Main d'Œuvre (Pièces Bonnes / Heure)", "Valeur": (kpiRaw.good / (kpiRaw.entries || 1)).toFixed(1), "Unité": "bon/h", "Cible / Norme": "Maximiser" },
    { "Pilier": "1. Workforce Efficiency [X]", "Indicateur": "Volume Brut Produit / Opérateur-Heure", "Valeur": (kpiRaw.produced / (kpiRaw.entries || 1)).toFixed(1), "Unité": "pcs/h", "Cible / Norme": "Cadence poste" },
    { "Pilier": "1. Workforce Efficiency [X]", "Indicateur": "Taux d'Utilisation Temps (Hors Arrêts)", "Valeur": (((kpiRaw.entries * 60 - kpiRaw.downtime) / Math.max(1, kpiRaw.entries * 60)) * 100).toFixed(1), "Unité": "%", "Cible / Norme": "≥ 90%" },

    // 2. Planning & Scheduling Effectiveness [X]
    { "Pilier": "2. Planning & Scheduling Effectiveness [X]", "Indicateur": "Taux d'Atteinte du Planning (Production Attainment)", "Valeur": kpiRaw.planned ? (kpiRaw.produced / kpiRaw.planned * 100).toFixed(1) : "N/D", "Unité": "%", "Cible / Norme": "≥ 90%" },
    { "Pilier": "2. Planning & Scheduling Effectiveness [X]", "Indicateur": "Écart de Production (Réalisé vs Prévu)", "Valeur": kpiRaw.planned ? (kpiRaw.produced - kpiRaw.planned) : "N/D", "Unité": "pièces", "Cible / Norme": "≥ 0" },
    { "Pilier": "2. Planning & Scheduling Effectiveness [X]", "Indicateur": "Volume Total Prévu", "Valeur": kpiRaw.planned || "N/D", "Unité": "pièces", "Cible / Norme": "Objectif OF" },

    // 3. Time to Delivery [X]
    { "Pilier": "3. Time to Delivery [X]", "Indicateur": "Takt Time Théorique Moyen Configuré", "Valeur": avgTakt, "Unité": "secondes/pc", "Cible / Norme": "Selon postes" },
    { "Pilier": "3. Time to Delivery [X]", "Indicateur": "Temps de Cycle Réel Estimé", "Valeur": (3600 / Math.max(1, kpiRaw.produced / (kpiRaw.entries || 1))).toFixed(1), "Unité": "secondes/pc", "Cible / Norme": "≤ Takt Time" },
    { "Pilier": "3. Time to Delivery [X]", "Indicateur": "Temps d'Arrêt Total de Ligne", "Valeur": kpiRaw.downtime || 0, "Unité": "minutes", "Cible / Norme": "Minimiser" },

    // 4. Product Quality [X]
    { "Pilier": "4. Product Quality [X]", "Indicateur": "Taux Qualité Global (First Pass Yield)", "Valeur": (kpiRaw.good / kpiRaw.produced * 100).toFixed(2), "Unité": "%", "Cible / Norme": "≥ 95.0%" },
    { "Pilier": "4. Product Quality [X]", "Indicateur": "Taux de Rebut Total", "Valeur": (kpiRaw.rejected / kpiRaw.produced * 100).toFixed(2), "Unité": "%", "Cible / Norme": "≤ 5.0%" },
    { "Pilier": "4. Product Quality [X]", "Indicateur": "Taux de Retouche Global", "Valeur": (kpiRaw.rework / kpiRaw.produced * 100).toFixed(2), "Unité": "%", "Cible / Norme": "≤ 3.0%" },

    // 5. Safety [X]
    { "Pilier": "5. Safety [X]", "Indicateur": "Jours Consécutifs Sans Accident du Travail", "Valeur": safetyDaysVal, "Unité": "jours", "Cible / Norme": "Zéro accident" },
    { "Pilier": "5. Safety [X]", "Indicateur": "Arrêts de Ligne Déclarés", "Valeur": kpiRaw.downtime || 0, "Unité": "minutes", "Cible / Norme": "Minimiser" }
  ] : [{ "Pilier": "Général", "Indicateur": "Aucune donnée disponible", "Valeur": "—", "Unité": "—", "Cible / Norme": "—" }];

  const configRows = db.prepare('SELECT key as "Clé", value as "Valeur" FROM app_config').all() as any[];

  // ---- Build Excel ----
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Livebox Monitor';
  workbook.created = new Date();

  const headerFill: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F4E79' } };
  const headerFont: Partial<ExcelJS.Font> = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
  const altRowFill: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE8F0FE' } };

  // 1. Add summary cover sheet first
  const cover = workbook.addWorksheet('Couverture');
  cover.mergeCells('A1:D1');
  cover.getCell('A1').value = 'Rapport de Production – Livebox Monitor';
  cover.getCell('A1').font = { bold: true, size: 16, color: { argb: 'FF1F4E79' } };
  cover.getCell('A3').value = 'Période :';
  cover.getCell('B3').value = `${q.from || 'Toutes dates'} → ${q.to || 'Toutes dates'}`;
  cover.getCell('A4').value = 'Généré le :';
  cover.getCell('B4').value = new Date().toLocaleString('fr-FR');
  cover.getCell('A5').value = 'Produit :';
  const prodRow = db.prepare("SELECT value FROM app_config WHERE key='product_name'").get() as any;
  cover.getCell('B5').value = prodRow ? prodRow.value : 'N/D';

  function addSheet(name: string, data: any[]) {
    const sheet = workbook.addWorksheet(name);
    if (!data.length) {
      sheet.addRow(['Aucune donnée disponible pour cette période']);
      return sheet;
    }
    const cols = Object.keys(data[0]);
    sheet.columns = cols.map(c => ({ header: c, key: c, width: Math.min(Math.max(c.length + 2, 12), 35) }));
    
    // Style headers
    const headerRow = sheet.getRow(1);
    headerRow.font = headerFont;
    headerRow.fill = headerFill;
    headerRow.height = 20;
    
    // Add data rows
    data.forEach((row, i) => {
      const r = sheet.addRow(row);
      if (i % 2 === 1) r.fill = altRowFill;
    });
    
    sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: cols.length } };
    sheet.views = [{ state: 'frozen', ySplit: 1 }];
    return sheet;
  }

  addSheet('1. Saisies Horaires', prodEntries);
  addSheet('2. Production Journalière', dailySummary);
  const stationSheet = addSheet('3. Production par Poste', stationSummary);
  addSheet('4. Contrôles Qualité', qualityAll);
  const paretoSheet = addSheet('5. Pareto Défauts', paretoData);
  const kpiSheet = addSheet('6. KPIs', kpis);
  addSheet('7. Configuration', configRows);

  // ---- Embed high-resolution PNG charts into Excel sheets ----
  if (stationSummary.length > 0) {
    const stationChartBuf = renderGroupedBarChart(
      'Production & Conformité par Poste (Pièces)',
      stationSummary.map(s => s['Code Poste']),
      [
        { name: 'Produit', color: '#3b82f6', values: stationSummary.map(s => Number(s['Total Produit']) || 0) },
        { name: 'Bonnes', color: '#10b981', values: stationSummary.map(s => Number(s['Total Bon']) || 0) },
        { name: 'Rebuts', color: '#ef4444', values: stationSummary.map(s => Number(s['Total Rejeté']) || 0) },
      ]
    );
    const imgId = workbook.addImage({ buffer: stationChartBuf as any, extension: 'png' });
    stationSheet.addImage(imgId, {
      tl: { col: 0, row: stationSummary.length + 3 },
      ext: { width: 760, height: 370 },
    });
  }

  if (paretoData.length > 0) {
    const paretoChartBuf = renderParetoChart(
      'Pareto des Défauts Qualité (Règle 80/20)',
      paretoData.map(p => ({
        label: p['Type Défaut'],
        count: Number(p['Total Rejetés']) || 0,
        cumulativePct: Number(p['Cumul %']) || 0,
      }))
    );
    const imgId = workbook.addImage({ buffer: paretoChartBuf as any, extension: 'png' });
    paretoSheet.addImage(imgId, {
      tl: { col: 0, row: paretoData.length + 3 },
      ext: { width: 760, height: 370 },
    });
  }

  if (kpiRaw && kpiRaw.produced > 0) {
    const attainmentPct = kpiRaw.planned > 0 ? Math.min(120, Math.round((kpiRaw.produced / kpiRaw.planned) * 100)) : 0;
    const qualityPct = Math.round((kpiRaw.good / kpiRaw.produced) * 100);
    const utilPct = Math.round(((kpiRaw.entries * 60 - kpiRaw.downtime) / Math.max(1, kpiRaw.entries * 60)) * 100);
    const kpiChartBuf = renderGroupedBarChart(
      'Synthèse Performance Atelier (%)',
      ['Atteinte Planning', 'Qualité (FPY)', 'Disponibilité Temps'],
      [{ name: 'Score (%)', color: '#6366f1', values: [attainmentPct, qualityPct, utilPct] }]
    );
    const imgId = workbook.addImage({ buffer: kpiChartBuf as any, extension: 'png' });
    kpiSheet.addImage(imgId, {
      tl: { col: 0, row: kpis.length + 3 },
      ext: { width: 720, height: 350 },
    });
  }

  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="livebox-rapport-${new Date().toISOString().split('T')[0]}.xlsx"`);
  await workbook.xlsx.write(res);
  res.end();
});

export default router;
