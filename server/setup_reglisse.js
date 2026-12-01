const Database = require('better-sqlite3');
const bcrypt = require('bcryptjs');
const { v4: uuidv4 } = require('uuid');
const fs = require('fs');
const path = require('path');

const DB_PATH = path.join(__dirname, '..', 'data', 'livebox.db');
const CSV_PATH = 'C:\\Users\\benza\\.gemini\\antigravity\\brain\\8d002cd4-a313-4473-b329-a11bbc1dbded\\scratch\\sagemcom_sample.csv';
const RETOUCHE_OUT = path.join(__dirname, '..', 'RETOUCHE_USINE_REGLISSE.csv');

const { initDatabase, getDb } = require('./dist/database');
initDatabase();
const db = getDb();
db.pragma('foreign_keys = OFF');

const hashPass = (pw) => bcrypt.hashSync(pw, 10);

// 1. Workshop & App Config
const workshopId = 'ws-reglisse-sagemcom';
const shiftId = 'shift-jour-8h30';

// Stations based on poste.xlsx (Table GSD + Table d'équilibrage + Tableau de correspondance)
const STATIONS = [
  { id: 'st-op1', code: 'OP1', name: 'Colle sur le bord du coq', factory: 'REGLISSE/POSAGE COLLE INTERIEUR', type: 'PRODUCTION', hourly: 200, daily: 1700, takt: 18.0, desc: 'GSD 18s (522 TMU) • 3 opérateurs • Charge 6.0s/p vs Takt 7.65s' },
  { id: 'st-op2', code: 'OP2', name: 'Pulvérisation colle', factory: 'REGLISSE/PULVERISATION COLLE', type: 'PRODUCTION', hourly: 200, daily: 1700, takt: 18.0, desc: 'GSD 18s (522 TMU) • 3 opérateurs • Charge 6.0s/p vs Takt 7.65s' },
  { id: 'st-op3', code: 'OP3', name: 'Mise en gabarit avec tissus (Velcro)', factory: 'REGLISSE/POSAGE VELCRO NOUVEAU', type: 'PRODUCTION', hourly: 80, daily: 680, takt: 45.0, desc: 'GSD 45s (1304 TMU) • 6 opérateurs • Charge 7.5s/p vs Takt 7.65s' },
  { id: 'st-op4', code: 'OP4', name: 'Presser le tissus / Finition Rabat', factory: 'REGLISSE/FINITION RABAT', type: 'PRODUCTION', hourly: 200, daily: 1700, takt: 9.92, desc: 'GSD 9.92s (2 Presses, 2p/cycle) • 2 opérateurs • Charge 4.96s/p' },
  { id: 'st-op5', code: 'OP5', name: 'Découpe laser unique (Goulot Machine)', factory: 'REGLISSE/DECOUPE LASER', type: 'PRODUCTION', hourly: 500, daily: 4250, takt: 8.14, desc: 'GSD 8.14s (1 Machine Laser, 2p/cycle) • 1 opérateur • GOULOT 8.14s > 7.65s' },
  { id: 'st-op6', code: 'OP6', name: 'Enlèvement matière (Démontage Velcro)', factory: 'REGLISSE/DEMONTAGE VELCRO', type: 'PRODUCTION', hourly: 250, daily: 2125, takt: 18.0, desc: 'GSD 18s (522 TMU) • 3 opérateurs • Charge 6.00s/p vs Takt 7.65s' },
  { id: 'st-op7', code: 'OP7', name: 'Contrôle de pièce (Semi-fini)', factory: 'REGLISSE/CONTRÔLE SEMI FINI', type: 'QUALITE', hourly: 200, daily: 1700, takt: 9.0, desc: 'GSD 9s • 3 contrôleuses • Charge 3.00s/p vs Takt 7.65s • Tri conforme / retouche' },
  { id: 'st-op8', code: 'OP8', name: 'Presser le badge (REGLISSE & SOSH)', factory: 'REGLISSE/POSAGE BADGE', type: 'PRODUCTION', hourly: 300, daily: 2550, takt: 6.58, desc: 'GSD 6.58s (1 Machine, 2p/cycle) • 2 opérateurs • Charge 3.29s/p' },
  { id: 'st-op9', code: 'OP9', name: 'Contrôle du produit final', factory: 'REGLISSE/CONTRÔLE FINAL', type: 'QUALITE', hourly: 600, daily: 5100, takt: 9.0, desc: 'GSD 9s • 2 contrôleuses • Charge 4.50s/p vs Takt 7.65s • Validation stock PF' },
  { id: 'st-ret-man', code: 'RET_MAN', name: 'Retouche Manuelle', factory: 'RETOUCHE MANUELLE', type: 'QUALITE', hourly: 60, daily: 510, takt: 60.0, desc: 'Opération usine Retouche Manuelle • 60 pcs/h' },
  { id: 'st-ret-auto', code: 'RET_AUTO', name: 'Retouche Automatique', factory: 'RETOUCHE AUTOMATIQUE', type: 'QUALITE', hourly: 125, daily: 1063, takt: 28.8, desc: 'Opération usine Retouche Automatique • 125 pcs/h' },
  { id: 'st-dist', code: 'DIST', name: 'Distribution / Manutention Parc Machine', factory: 'DISTRIBUTION', type: 'LOGISTIQUE', hourly: 0, daily: 0, takt: 0, desc: 'Manutention & distribution inter-postes (sans quantité bonne/mauvaise)' },
];

// Defect / Retouche types
const DEFECT_TYPES = [
  { id: 'def-ret-man', code: 'RET-MAN', name: 'Retouche Manuelle (Usine)', op: 'QUALITE', desc: 'Pièces orientées vers RETOUCHE MANUELLE (60 pcs/h)' },
  { id: 'def-ret-auto', code: 'RET-AUTO', name: 'Retouche Automatique (Usine)', op: 'QUALITE', desc: 'Pièces orientées vers RETOUCHE AUTOMATIQUE (125 pcs/h)' },
  { id: 'def-tri', code: 'RET-TRI', name: 'Tri / Contrôle Pièce', op: 'QUALITE', desc: 'Tri qualité / séparation pièces non conformes' },
  { id: 'def-colle', code: 'RET-COLLE', name: 'Défaut Colle (3H / Surplus / Manque)', op: 'QUALITE', desc: 'Reprise collage intérieur ou pulvérisation colle' },
  { id: 'def-velcro', code: 'RET-VELCRO', name: 'Défaut Velcro / Démontage', op: 'QUALITE', desc: 'Velcro mal positionné nécessitant démontage' },
  { id: 'def-sosh', code: 'RET-SOSH', name: 'Séparation / Retouche Badge SOSH', op: 'QUALITE', desc: 'Reprise ou tri badge SOSH/REGLISSE' },
  { id: 'def-dist', code: 'RET-DIST', name: 'Reprise Distribution / Lot', op: 'QUALITE', desc: 'Anomalie détectée lors de la distribution' },
];

// Operators from production data + capability R% + primary station
const OPERATORS = [
  { mat: '2059', name: 'YASMINE RHAIEM', primary: 'st-op1', extra: ['st-op2', 'st-op3', 'st-ret-man'], rAvg: 88, note: 'Polyvalente OP1/OP2/OP3/Retouche • R% moy: 88%' },
  { mat: '1712', name: 'YOSRA FATHALLAH', primary: 'st-op1', extra: ['st-op6'], rAvg: 90, note: 'Spécialiste OP1 Colle Intérieur • R% moy: 90%' },
  { mat: '2130', name: 'SIWAR BANNOUR', primary: 'st-op1', extra: ['st-op2', 'st-op6'], rAvg: 85, note: 'OP1 Colle Intérieur • R% moy: 85%' },
  { mat: '2326', name: 'MED AZIZ FERCHICHI', primary: 'st-op2', extra: [], rAvg: 88, note: 'OP2 Pulvérisation Colle • R% moy: 88%' },
  { mat: '2540', name: 'MARWEN GHDESS', primary: 'st-op2', extra: ['st-ret-man'], rAvg: 88, note: 'OP2 Pulvérisation Colle • R% moy: 88%' },
  { mat: '2367', name: 'WASSIM LAAJIMI', primary: 'st-op2', extra: ['st-op5'], rAvg: 82, note: 'OP2 Pulvérisation Colle / OP5 Laser • R% moy: 82%' },
  { mat: '1800', name: 'OMAR SMACH', primary: 'st-op2', extra: [], rAvg: 68, note: 'OP2 Pulvérisation Colle • R% moy: 68%' },
  { mat: '2766', name: 'MONDHER BELLELLI', primary: 'st-op2', extra: [], rAvg: 78, note: 'OP2 Pulvérisation Colle • R% moy: 78%' },
  { mat: '2354', name: 'MARIEM MILI', primary: 'st-op3', extra: ['st-op6', 'st-op5'], rAvg: 88, note: 'OP3 Posage Velcro • R% moy: 88%' },
  { mat: '2521', name: 'MARWA GANNOUNI', primary: 'st-op3', extra: ['st-op6'], rAvg: 80, note: 'OP3 Posage Velcro • R% moy: 80%' },
  { mat: '2063', name: 'YOSRA BEN CHIKH SALAH', primary: 'st-op3', extra: ['st-op4', 'st-op8'], rAvg: 93, note: 'Polyvalente OP3/OP4/OP8 • R% moy: 93%' },
  { mat: '2530', name: 'SABRINE SAIDI', primary: 'st-op3', extra: ['st-op6'], rAvg: 78, note: 'OP3 Posage Velcro / OP6 Démontage • R% moy: 78%' },
  { mat: '2526', name: 'NABILA LAAFIF', primary: 'st-op3', extra: ['st-op6'], rAvg: 82, note: 'OP3 Posage Velcro • R% moy: 82%' },
  { mat: '2076', name: 'SIHEM MAGROUN', primary: 'st-op3', extra: ['st-op6'], rAvg: 88, note: 'OP3 Posage Velcro • R% moy: 88%' },
  { mat: '2360', name: 'AMEL MANSOUR', primary: 'st-op3', extra: ['st-op4', 'st-op6'], rAvg: 84, note: 'OP3 Posage Velcro (6.5h/8.5h) • R% moy: 84%' },
  { mat: '1991', name: 'RANIM SALAH', primary: 'st-op3', extra: ['st-op4', 'st-op5'], rAvg: 85, note: 'Polyvalente OP3/OP4/OP5 Laser • R% moy: 85%' },
  { mat: '2249', name: 'OLFA KHALIFA', primary: 'st-op3', extra: ['st-op1', 'st-op6'], rAvg: 60, note: 'OP3 Posage Velcro / OP1 • R% moy: 60%' },
  { mat: '2243', name: 'SOUHIR GUIDOUM', primary: 'st-op3', extra: ['st-op6', 'st-op1'], rAvg: 50, note: 'OP3 Posage Velcro / OP6 • R% moy: 50%' },
  { mat: '1376', name: 'HAYFA DHAWEDI', primary: 'st-op3', extra: [], rAvg: 44, note: 'OP3 Posage Velcro • R% moy: 44%' },
  { mat: '1359', name: 'RIHEM BANNOUR', primary: 'st-op3', extra: [], rAvg: 62, note: 'OP3 Posage Velcro • R% moy: 62%' },
  { mat: '2247', name: 'AYA CHABCHOUB', primary: 'st-op4', extra: ['st-ret-man', 'st-op5'], rAvg: 125, note: 'Top Performeuse OP4 Finition Rabat • R% moy: 125%' },
  { mat: '1282', name: 'ISLEM KHLIFI', primary: 'st-op4', extra: ['st-op5', 'st-op3', 'st-op8'], rAvg: 102, note: 'Polyvalente OP4/OP5/OP3 • R% moy: 102%' },
  { mat: '2401', name: 'RIHEM HLILA', primary: 'st-op4', extra: [], rAvg: 107, note: 'OP4 Finition Rabat • R% moy: 107%' },
  { mat: '2069', name: 'MARWA E ZENA', primary: 'st-op4', extra: ['st-ret-man', 'st-op6', 'st-op8'], rAvg: 75, note: 'Polyvalente OP4/Retouche/OP6/OP8 • R% moy: 75%' },
  { mat: '2470', name: 'RANIM AWEDI', primary: 'st-op5', extra: ['st-op8', 'st-op3'], rAvg: 78, note: 'OP5 Découpe Laser / OP8 Badge • R% moy: 78%' },
  { mat: '2252', name: 'MAHA SASSI', primary: 'st-op5', extra: ['st-op3', 'st-op6', 'st-ret-man'], rAvg: 75, note: 'Polyvalente OP5 Laser/OP3/Retouche • R% moy: 75%' },
  { mat: '1274', name: 'SANA KHAYAT', primary: 'st-op5', extra: [], rAvg: 90, note: 'OP5 Découpe Laser • R% moy: 90%' },
  { mat: '262', name: 'SAIDA KRAYMIA', primary: 'st-op6', extra: ['st-op5'], rAvg: 77, note: 'OP6 Démontage Velcro / OP5 Laser • R% moy: 77%' },
  { mat: '2557', name: 'MBARKA ZAYED', primary: 'st-op6', extra: ['st-op5'], rAvg: 89, note: 'OP6 Démontage Velcro • R% moy: 89%' },
  { mat: '1830', name: 'ILEF BEN MOSTFA', primary: 'st-op6', extra: [], rAvg: 54, note: 'OP6 Démontage Velcro • R% moy: 54%' },
  { mat: '1872', name: 'NESRINE EL HENI', primary: 'st-op6', extra: [], rAvg: 54, note: 'OP6 Démontage Velcro • R% moy: 54%' },
  { mat: '799', name: 'MOUNIRA CHAHLOUL', primary: 'st-op8', extra: ['st-op6'], rAvg: 86, note: 'OP8 Posage Badge (REGLISSE & SOSH) • R% moy: 86%' },
  { mat: '2396', name: 'HADIR SALEM', primary: 'st-op8', extra: ['st-op6'], rAvg: 93, note: 'OP8 Posage Badge (REGLISSE & SOSH) • R% moy: 93%' },
  { mat: '1442', name: 'ABIR JMILI', primary: 'st-ret-man', extra: ['st-ret-auto', 'st-op3', 'st-op6'], rAvg: 120, note: 'Spécialiste Retouche Manuelle & Auto • R% moy: 120%' },
  { mat: '1727', name: 'KAWTHER MOSTFA', primary: 'st-dist', extra: ['st-op1', 'st-ret-man'], rAvg: 85, note: 'Distribution Parc Machine' },
  { mat: '2528', name: 'MARAM MAHJOUB', primary: 'st-dist', extra: ['st-op1', 'st-op6'], rAvg: 85, note: 'Distribution & Support OP1' },
  { mat: '2457', name: 'KAWTHER HARRABI', primary: 'st-dist', extra: ['st-op2', 'st-op5', 'st-ret-man'], rAvg: 80, note: 'Distribution & Support OP2/Retouche' },
  { mat: '2318', name: 'ISMAHENE CHALBI', primary: 'st-dist', extra: ['st-op6'], rAvg: 85, note: 'Distribution Parc Machine' },
  { mat: '2529', name: 'LAILA ZAHI', primary: 'st-op7', extra: ['st-dist'], rAvg: 85, note: 'Contrôle Qualité / Distribution' },
];

const tx = db.transaction(() => {
  // Clean operational tables before seeding fresh Reglisse setup (preserve admin)
  db.prepare('DELETE FROM audit_log').run();
  db.prepare('DELETE FROM quality_defects').run();
  db.prepare('DELETE FROM production_entries').run();
  db.prepare('DELETE FROM worker_station_assignments').run();
  db.prepare('DELETE FROM workers').run();
  db.prepare('DELETE FROM stations').run();
  db.prepare('DELETE FROM shifts').run();
  db.prepare('DELETE FROM workshops').run();
  db.prepare('DELETE FROM defect_types').run();
  db.prepare('DELETE FROM production_orders').run();
  db.prepare("DELETE FROM users WHERE username != 'admin'").run();

  // App config
  const upsertCfg = db.prepare(`INSERT INTO app_config (key, value, updated_at) VALUES (?, ?, datetime('now')) ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=datetime('now')`);
  upsertCfg.run('app_name', 'Reglisse / Sagemcom');
  upsertCfg.run('product_name', 'REGLISSE (Sagemcom)');
  upsertCfg.run('setup_complete', 'true');
  upsertCfg.run('takt_time_seconds', '7.65');
  upsertCfg.run('daily_target', '4000');

  // Workshop
  db.prepare('INSERT INTO workshops (id, name, description, active) VALUES (?, ?, ?, 1)')
    .run(workshopId, 'Atelier REGLISSE / SAGEMCOM', '540 min ouverture / 510 min net (30 600s) • Takt Time 7.65s • Objectif 4000 pcs/j');

  // Shift
  db.prepare('INSERT INTO shifts (id, workshop_id, name, start_time, end_time, active) VALUES (?, ?, ?, ?, ?, 1)')
    .run(shiftId, workshopId, 'Équipe Jour (8h30)', '07:00', '15:30');

  // Stations
  const insStation = db.prepare('INSERT INTO stations (id, workshop_id, code, name, description, operation_type, daily_target, hourly_target, takt_time_seconds, active) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)');
  for (const s of STATIONS) {
    insStation.run(s.id, workshopId, s.code, s.name, `${s.factory} | ${s.desc}`, s.type, s.daily, s.hourly, s.takt);
  }

  // Defect types
  const insDef = db.prepare('INSERT INTO defect_types (id, code, name, description, operation_type, active) VALUES (?, ?, ?, ?, ?, 1)');
  for (const d of DEFECT_TYPES) {
    insDef.run(d.id, d.code, d.name, d.desc, d.op);
  }

  // Standard role accounts
  const insUser = db.prepare('INSERT INTO users (id, username, password_hash, full_name, role, active) VALUES (?, ?, ?, ?, ?, 1)');
  insUser.run('user-chef-reglisse', 'chef_atelier', hashPass('chef123'), "Chef d'Atelier Reglisse", 'chef_atelier');
  insUser.run('user-saisie-reglisse', 'saisie_prod', hashPass('saisie123'), 'Agent de Saisie Production', 'operateur_prod');
  insUser.run('user-qual-op7', 'qualite_op7', hashPass('qualite123'), 'Contrôleur Qualité OP7', 'qualite_OP7');
  insUser.run('user-qual-op9', 'qualite_op9', hashPass('qualite123'), 'Contrôleur Qualité OP9', 'qualite_OP9');

  // Scope qualite_op7 & qualite_op9
  const insScope = db.prepare('INSERT OR IGNORE INTO user_scopes (id, user_id, station_id) VALUES (?, ?, ?)');
  insScope.run(uuidv4(), 'user-qual-op7', 'st-op7');
  insScope.run(uuidv4(), 'user-qual-op9', 'st-op9');

  // Workers + assignments + individual operator accounts
  const insWorker = db.prepare('INSERT INTO workers (id, employee_id, full_name, active, notes) VALUES (?, ?, ?, 1, ?)');
  const insAssign = db.prepare('INSERT INTO worker_station_assignments (id, worker_id, station_id, is_primary) VALUES (?, ?, ?, ?)');
  const opPassHash = hashPass('sagem2026');

  const workerMap = {};
  for (const op of OPERATORS) {
    const wid = `wrk-${op.mat}`;
    workerMap[op.mat] = wid;
    insWorker.run(wid, op.mat, op.name, op.note);
    insAssign.run(uuidv4(), wid, op.primary, 1);
    for (const ex of op.extra) {
      insAssign.run(uuidv4(), wid, ex, 0);
    }
    const role = (op.primary === 'st-op7' || op.primary === 'st-op9' || op.primary === 'st-ret-man') ? 'qualite' : 'operateur_prod';
    insUser.run(`user-op-${op.mat}`, op.mat, opPassHash, op.name, role);
  }

  // Clean slate: NO production entries, NO quality defects, NO production orders, NO backups
  if (fs.existsSync(RETOUCHE_OUT)) fs.unlinkSync(RETOUCHE_OUT);
  const backupsDir = path.join(__dirname, '..', 'data', 'backups');
  if (fs.existsSync(backupsDir)) fs.rmSync(backupsDir, { recursive: true, force: true });

  console.log(`Setup complete (clean production): ${STATIONS.length} stations, ${OPERATORS.length} operators + assignments + accounts. 0 production entries, 0 quality defects, 0 backups.`);
});

tx();
db.pragma('foreign_keys = ON');
db.close();
