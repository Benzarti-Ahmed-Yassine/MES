# Reglisse / Sagemcom — Architecture, KPIs par Interface & Communication Système

Ce document décrit :
1. **La communication globale du système** (Client React ↔ API Express ↔ Base SQLite + flux métier).
2. **Chaque interface de l’application**, ses **rôles autorisés**, ses **endpoints API**, ainsi que les **KPI et graphiques supervisés**.

---

## 1. Architecture & Communication Globale du Système

### 1.1 Stack & Flux Technique

```
┌─────────────────────────────────────────────────────────────────────────┐
│                         NAVIGATEUR (Client React)                       │
│  Port 5173 (Vite) • React + TypeScript + Tailwind + Zustand + Recharts  │
│  • authStore (lbm_token + lbm_impersonator dans localStorage)           │
│  • Client HTTP Axios (src/lib/api.ts) -> injecte Bearer JWT             │
└──────────────────────────────────┬──────────────────────────────────────┘
                                   │ HTTP/JSON (REST API + JWT)
                                   ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                       SERVEUR BACKEND (Node / Express)                  │
│  Port 3001 • TypeScript • Middleware Auth + RBAC + Scopes + Délégation  │
│                                                                         │
│  /api/auth        -> Login, utilisateurs, impersonation, délégations    │
│  /api/config      -> Paramètres atelier, OF, types défauts, reset       │
│  /api/workers     -> Opérateurs & affectations postes                   │
│  /api/stations    -> Postes / Opérations & objectifs (Takt, cible/h)    │
│  /api/shifts      -> Équipes & horaires (start_time / end_time)         │
│  /api/production  -> Saisies horaires, workflow 5 statuts, validation   │
│  /api/quality     -> Contrôles qualité, rebuts, retouches, Pareto       │
│  /api/dashboard   -> Agrégats KPI & tendances                           │
│  /api/export      -> Génération Excel officielle                        │
│  /api/audit       -> Journal complet de traçabilité                     │
└──────────────────────────────────┬──────────────────────────────────────┘
                                   │ better-sqlite3 (Transactionnel)
                                   ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                    BASE DE DONNÉES (data/livebox.db)                    │
│  users • user_station_scopes • role_delegations • workshops • shifts    │
│  stations • workers • worker_station_assignments • production_orders    │
│  production_entries • quality_defects • defect_types • app_config       │
│  audit_log                                                              │
└─────────────────────────────────────────────────────────────────────────┘
```

### 1.2 Flux Métier & Séparation des Responsabilités (SoD)

```
[1. Admin]
  Configure Postes, Équipes, OF, Opérateurs, Comptes & Périmètres
       │
       ├──► [2. Agent de Saisie Production] (/production/grille)
       │      Saisit les quantités produites (Matrice Opérateur × Heures)
       │      Statuts : Brouillon ──► Soumis
       │
       ├──► [3. Contrôleur Qualité] (/qualite/station & /qualite/operateurs)
       │      Inspecte, déclare Rebuts / Retouches / Défauts par poste & opérateur
       │      (Ne modifie pas les quantités de production)
       │
       └──► [4. Chef d'Atelier] (/chef-atelier & /production/historique)
              • Supervise KPI, Écarts de Cadence, Yamazumi (Goulots), WIP, Pareto
              • Valide / Renvoie en correction / Verrouille les saisies (SoD)
              • Rectifie les positions (affectations postes) des opérateurs
              • Exporte les rapports Excel (/export)
```

### 1.3 Sécurité & Traçabilité
- **Authentification JWT** : Chaque requête `/api/*` porte `Authorization: Bearer <token>`.
- **RBAC + Périmètres (`stationScopes`) + Délégations (`delegatedRoles`)** : Vérifiés côté serveur avant toute lecture/écriture sensible.
- **Séparation des tâches (SoD)** : L'agent qui crée une saisie de production ne peut pas la valider.
- **Impersonation Admin** : `POST /api/auth/impersonate/:id` permet à l'admin d'accéder à un compte sans mot de passe (avec bannière active et trace `IMPERSONATE` dans `audit_log`).
- **Journal d'Audit (`audit_log`)** : Enregistre utilisateur, action, module, ancienne/nouvelle valeur et motif.

---

## 2. Interfaces, KPIs & Graphiques Supervisés

### 2.1 Cockpit Responsable d'Atelier — `/chef-atelier` (`ChefAtelierView.tsx`)
- **Rôles** : `chef_atelier`, `responsable_atelier`, `admin` (+ délégation)
- **APIs consommées** : `GET /api/production`, `GET /api/quality`, `GET /api/quality/pareto`, `GET /api/shifts`, `GET /api/stations`, `GET /api/workers`, `GET /api/config`, `POST /api/production/:id/validate`
- **KPIs supervisés (5 Piliers MES)** :
  1. **Workforce Efficiency** : moyenne pièces bonnes/heure + efficience nette (`totalGood / totalProduced × 100`)
  2. **Planning Effectiveness** : taux d'atteinte (`totalProduced / totalPlanned × 100`) + ratio Réalisé / Prévu
  3. **Time to Delivery** : **Takt Time** moyen (`netProductionSeconds / daily_target` ou `3600 / hourly_target`) + **Encours WIP** total
  4. **Product Quality** : **First Pass Yield** (`totalGood / totalProduced × 100`) + total rebuts
  5. **Safety** : jours sans accident (`safety_days`) + arrêts déclarés (`totalDowntime` en min)
- **Graphiques & Tableaux** :
  1. **Production & Conformité par Étape** (`BarChart`) : Produit / Bon / Rebuts par poste
  2. **Cadence Horaire vs Objectif** (`ComposedChart`) : Production horaire vs objectif horaire
  3. **Évolution des Encours (WIP) Inter-Étapes** (`BarChart`) : Encours entre postes consécutifs
  4. **Pareto des Défauts Qualité (80/20)** (`ComposedChart`) : Rejetés, Retouchés, Cumul `%` et seuil `80%`
  5. **Performance par Opérateur** (`ComposedChart`) : Bonnes, Rebuts, Qualité `%`, Score Global `%`
  6. **Évaluation Globale par Opération** (`ComposedChart`) : Atteinte `%`, Conformité `%`, Score Opération `%`
  7. **Écart de Cadence par Opération (`pcs/h`)** (`BarChart`) : `Cadence réelle - Objectif horaire` (Vert ≥ 0, Rouge < 0)
  8. **Écart de Cadence par Opérateur (`pcs/h`)** (`BarChart`) : `Cadence réelle - Cadence cible` par opérateur
  9. **Diagramme de Yamazumi** (`ComposedChart`) : Temps de cycle unitaire (`VA` + `Non-Qualité` + `Arrêts` en `s/pcs`) vs ligne **Takt Time** + détection automatique du **poste goulot**
  - *+ Tableaux détaillés* : Évaluation individuelle des opérateurs, Matrice Opérateur × Opération, Évaluation par Opération, Journal de traçabilité.

---

### 2.2 Tableau de Bord Admin — `/` (`Dashboard.tsx`)
- **Rôles** : `admin`
- **APIs consommées** : `GET /api/dashboard`, `GET /api/stations`, `GET /api/shifts`
- **10 KPIs supervisés** :
  - `Total produit` (pcs), `Total bon` (pcs), `Taux qualité` (%), `Taux défaut` (%), `Taux retouche` (%), `Atteinte prod.` (%), `Moy. produit/h` (pcs/h), `Rejetés` (pcs), `Retouchés` (pcs), `Takt time` (s)
- **Graphiques** :
  1. **Production journalière** (`BarChart`) : Produit vs Bon vs Prévu par date
  2. **Tendance horaire** (`LineChart`) : Produit et Bon par créneau horaire (`H1..H24`)

---

### 2.3 Grille Saisie Production — `/production/grille` (`ProductionGrid.tsx`)
- **Rôles** : `operateur_prod`, `saisie_prod`
- **APIs consommées** : `GET /api/stations`, `GET /api/workers`, `GET /api/shifts`, `GET /api/config/production-orders`, `GET /api/production`, `POST /api/production/batch`
- **Supervision locale** :
  - Matrice **Opérateurs (lignes) × Heures du shift (colonnes)** (sans colonnes rebut/retouche)
  - Total produit par opérateur, Total par heure, `% Atteinte` vs objectif horaire, indicateur de synchronisation/sauvegarde, statuts (`Brouillon`, `Soumis`, `À corriger`, `Validé`, `Verrouillé`)
  - Historique personnel du jour

---

### 2.4 Historique & Validation — `/production/historique` (`ProductionHistory.tsx`)
- **Rôles** : `chef_atelier`, `responsable_atelier`, `admin`
- **APIs consommées** : `GET /api/production`, `POST /api/production/:id/validate`, `PUT /api/production/:id`
- **Supervision** :
  - Consultation filtrée de toutes les saisies (date, poste, équipe, opérateur, statut)
  - Actions de workflow : **Valider**, **Renvoyer en correction** (motif obligatoire), **Verrouiller**
  - Historique des corrections effectuées

---

### 2.5 Qualité par Opérateur — `/qualite/operateurs` (`QualityOperatorPage.tsx`)
- **Rôles** : `chef_atelier`, `responsable_atelier`, `qualite`, `controleur`, `qualite_*`, `controleur_*`, `admin`
- **APIs consommées** : `GET /api/production`, `GET /api/quality`, `GET /api/stations`, `GET /api/workers`, `GET /api/shifts`, `GET /api/config/defect-types`, `POST /api/quality` (réservé aux contrôleurs qualité ; le Chef d'Atelier est en lecture seule)
- **4 KPIs supervisés** :
  - `Volume Analysé` (pcs), `Taux de Rebut Global` (%), `Taux de Retouche Global` (%), `Conformité Globale` (%)
- **Graphiques** :
  1. **Taux de Rebut & Retouche par Opérateur (%)** (`ComposedChart`) : Taux Rebut `%`, Taux Retouche `%`, Conformité `%`
  2. **Volumes Rebuts vs Retouches par Opérateur** (`BarChart`) : Pièces rebutées vs retouchées par opérateur

---

### 2.6 Analyse Pareto Qualité — `/qualite/analyse` (`QualityAnalysis.tsx`)
- **Rôles** : `chef_atelier`, `responsable_atelier`, `admin`
- **APIs consommées** : `GET /api/quality/pareto`, `GET /api/quality`, `GET /api/quality/trend`
- **3 KPIs supervisés** :
  - `Total défauts`, `Types de défauts`, `Entrées qualité`
- **Graphiques** :
  1. **Pareto des défauts (80/20)** (`ComposedChart`) : Rejetés + Retouchés + Cumul `%` + seuil `80%`
  2. **Évolution des défauts dans le temps** (`LineChart`) : Rejetés, Retouchés, Inspectés par date

---

### 2.7 Fiche Contrôle Qualité Poste — `/qualite/station` & `/qualite/:stationParam` (`QualityStationView.tsx`)
- **Rôles** : `qualite`, `controleur`, `qualite_<CODE>`, `controleur_<CODE>`
- **APIs consommées** : `GET /api/stations`, `GET /api/workers`, `GET /api/shifts`, `GET /api/config/defect-types`, `GET /api/production`, `GET /api/quality`, `POST /api/quality`, `POST /api/quality/batch`
- **4 KPIs supervisés** :
  - `Inspectés`, `Conformes`, `Rejetés / Rebuts`, `Retouches`
- **Consultation contextuelle** : Quantités produites par poste/OF pour vérifier la cohérence des quantités inspectées (sans droit de modification de la production).

---

### 2.8 Opérateurs & Positions — `/operateurs` (`Workers.tsx`)
- **Rôles** : `admin` (création, coordonnées, activation/désactivation, affectations), `chef_atelier` / `responsable_atelier` (rectification des **positions / postes** uniquement)
- **APIs consommées** : `GET /api/workers`, `POST /api/workers` (admin), `PUT /api/workers/:id` (admin complet / chef positions uniquement), `DELETE /api/workers/:id` (admin)

---

### 2.9 Postes & Opérations — `/postes` (`Stations.tsx`)
- **Rôles** : `admin`
- **APIs consommées** : `GET /api/stations`, `POST /api/stations`, `PUT /api/stations/:id`, `DELETE /api/stations/:id`
- **Paramètres gérés** : Code poste, nom, type d'opération (`PRODUCTION` / `QUALITE`), `hourly_target`, `daily_target`, `takt_time_seconds`, ordre de flux.

---

### 2.10 Configuration & Comptes — `/configuration` (`Configuration.tsx`)
- **Rôles** : `admin`
- **APIs consommées** : `/api/config`, `/api/auth/users`, `/api/auth/impersonate/:id`, `/api/auth/delegations`, `/api/shifts`, `/api/config/defect-types`, `/api/config/production-orders`, `/api/config/reset-preview`, `/api/config/reset`
- **Fonctions clés** : Gestion des comptes & périmètres, **Accès direct aux comptes (`🔑 Accéder`)**, délégations temporaires, équipes, défauts, OF, et Reset sécurisé avec sauvegarde préalable et mot de passe.

---

### 2.11 Journal d'Audit & Export Excel — `/audit` (`AuditPage.tsx`) & `/export` (`ExportPage.tsx`)
- **Journal Audit (`/audit`, Admin)** : `GET /api/audit` — traçabilité complète des créations, modifications, validations, rejets, impersonations et resets.
- **Export Excel (`/export`, Chef d'Atelier & Admin)** : `GET /api/export/excel` — export consolidé (production, qualité, écarts, OF, postes).
