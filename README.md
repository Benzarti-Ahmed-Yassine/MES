# Livebox Monitor – Système MES & Pilotage Lean d'Atelier
### Atelier Plasturgie & Assemblage – Coque Orange Livebox Wi-Fi 7

Application SaaS modulaire, ultra-réactive et personnalisable pour le suivi de production horaire, le contrôle qualité multi-postes dynamique et le pilotage Lean temps réel.

---

## 📑 Sommaire
1. [Pourquoi la séparation stricte des vues par rôle ?](#-pourquoi-la-séparation-stricte-des-vues-par-rôle-)
2. [Matrice des 4 Rôles & Sécurité](#-matrice-des-4-rôles--sécurité)
3. [Architecture des Vues Dédiées](#-architecture-des-vues-dédiées)
   - [Vue 1 : Agent de Saisie de Production](#1-vue-agent-de-saisie-de-données-de-production-saisie_prod--operateur)
   - [Vue 2 : Responsable / Chef d'Atelier](#2-vue-responsable--chef-datelier-chef_atelier)
   - [Vue 3 : Postes Qualité Dynamiques (OP7, OP9, et configurables)](#3-vue-contrôle-qualité-modulaire-op7-op9-et-postes-personnalisés)
   - [Vue 4 : Administrateur d'Atelier](#4-vue-administrateur-datelier-admin)
4. [Piliers MES & Indicateurs Lean Validés](#-piliers-mes--indicateurs-lean-validés)
   - [Pilier 1 : Efficience de la Main-d'Œuvre (Workforce Efficiency)](#1-workforce-efficiency-efficience-de-la-main-dœuvre)
   - [Pilier 2 : Efficacité de la Planification (Planning & Scheduling Effectiveness)](#2-planning--scheduling-effectiveness-efficacité-du-planning)
   - [Pilier 3 : Délais & Fluidité de Ligne (Time to Delivery)](#3-time-to-delivery-temps-de-cycle--en-cours-wip)
   - [Pilier 4 : Qualité Produit (Product Quality)](#4-product-quality-qualité-produit)
   - [Pilier 5 : Sécurité & Disponibilité Humaine (Safety)](#5-safety-sécurité-au-travail)
5. [Configuration Dynamique de l'Atelier](#-configuration-dynamique-de-latelier)
6. [Structure de l'Export Excel Professionnel](#-structure-de-lexport-excel-professionnel)
7. [Installation & Démarrage](#-installation--démarrage)

---

## 🎯 Pourquoi la séparation stricte des vues par rôle ?

Dans la première itération, un tableau de bord global unique regroupait l'ensemble des graphiques et des formulaires pour offrir une démonstration immédiate. Cependant, dans les standards industriels **Lean Manufacturing & MES (Manufacturing Execution System)**, regrouper tous les rôles sur un même écran présente des limites critiques :

1. **Charge cognitive et risque d'erreur de saisie** : Un opérateur sur ligne ne doit pas être distrait par des analyses Pareto complexes ou des paramètres d'administration. Il a besoin d'une interface de saisie ultra-rapide sous forme de grille horaire (type tableur).
2. **Confidentialité et cloisonnement des responsabilités** : Les contrôleurs qualité d'un poste amont (ex: OP7 Injection) ont une grille de contrôle différente de ceux d'un poste aval (ex: OP9 Assemblage clipsage). Chacun doit être focalisé sur ses critères de conformité sans risquer d'altérer la saisie d'un autre poste.
3. **Cockpit managérial pour le Chef d'Atelier** : Le superviseur ne fait pas de saisie unitaire ; il a besoin d'une vision hélicoptère, de la traçabilité complète, de la détection des goulots d'étranglement (WIP inter-postes) et de la validation formelle des données.
4. **Gouvernance et flexibilité (Admin)** : L'administrateur paramètre les postes, les équipes et les défauts sans que le schéma de l'usine ne soit figé en dur.

Désormais, **l'application isole rigoureusement l'expérience utilisateur dès l'authentification** : la barre latérale, les routes et les pages affichées s'adaptent automatiquement au rôle de la session.

---

## 👥 Matrice des 4 Rôles & Sécurité

L'architecture s'articule autour de **4 profils d'utilisateurs** :

| Rôle dans l'application | Identifiant par défaut / Type | Profil cible | Droits & Vues accessibles |
|---|---|---|---|
| **1. Agent de Saisie Production** | `saisie_prod` ou `operateur` | Opérateur de ligne de production | **Uniquement la Grille de Saisie Horaire**. Saisie matricielle rapide des quantités produites et rejetées par tranche horaire. |
| **2. Chef d'Atelier** | `chef_atelier` ou `responsable_atelier` | Superviseur / Responsable de Production | **Cockpit Chef d'Atelier** : Vision globale, équilibrage de ligne, suivi des goulots, traçabilité exhaustive, validation des shifts et export Excel officiel. |
| **3. Contrôleur Qualité** *(dynamique)* | Ex: `controleur_op7`, `controleur_op9`, `controleur_op12`... | Opératrice / Opérateur de Contrôle Qualité | **Vue Qualité dédiée au poste assigné**. Grille de saisie des défauts spécifiques au poste (aspect, bavures, clipsage, etc.), calcul du taux de rebut et validation du lot. |
| **4. Administrateur** | `admin` (mdp: `admin123`) | Ingénieur Méthodes / Responsable SI | **Accès total** : Paramétrage dynamique des ateliers, création/suppression de postes, gestion des types de défauts, création des comptes utilisateurs et rôles. |

---

## 🖥️ Architecture des Vues Dédiées

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                            AUTHENTIFICATION JWT                             │
└──────────────────────────────────────┬──────────────────────────────────────┘
                                       │
         ┌─────────────────────────────┼─────────────────────────────┐
         ▼                             ▼                             ▼
┌──────────────────┐          ┌──────────────────┐          ┌──────────────────┐
│  AGENT DE SAISIE │          │ POSTES QUALITÉ   │          │  CHEF D'ATELIER  │
│    PRODUCTION    │          │    DYNAMIQUES    │          │  (RESPONSABLE)   │
├──────────────────┤          ├──────────────────┤          ├──────────────────┤
│ • Grille horaire │          │ • OP7 Injection  │          │ • Cockpit Lean   │
│   type tableur   │          │ • OP9 Assemblage │          │ • WIP & Goulots  │
│ • Saisie batch   │          │ • Postes custom  │          │ • Traçabilité    │
│ • Calcul auto B=P-R         │ • Saisie défauts │          │ • Export Excel   │
└──────────────────┘          └──────────────────┘          └──────────────────┘
                                                                     ▲
                                                                     │
                                                      ┌──────────────┴─────────┐
                                                      │     ADMINISTRATEUR     │
                                                      ├────────────────────────┤
                                                      │ • Postes & Opérations  │
                                                      │ • Types de défauts     │
                                                      │ • Utilisateurs & Rôles │
                                                      │ • Shifts & Horaires    │
                                                      └────────────────────────┘
```

### 1. Vue Agent de Saisie de Données de Production (`saisie_prod` / `operateur`)
*Conçue pour un environnement d'atelier tactile ou clavier rapide.*
- **Format Tableur Ergonomique** : Une ligne par tranche horaire de l'équipe (ex: `06:00-07:00`, `07:00-08:00`...).
- **Automatisation Lean** : L'opérateur saisit la quantité totale produite ($P$) et les pièces rejetées ($R$). Le système calcule instantanément les pièces bonnes ($B = P - R$) et le taux de conformité horaire.
- **Enregistrement par lot en 1 clic** : Sauvegarde synchrone de toutes les heures du shift pour éviter les allers-retours fastidieux.
- **Protection contre les doublons** : Contrainte d'unicité SQLite stricte garantissant qu'aucune heure n'est écrasée ou dupliquée par inadvertance.

### 2. Vue Responsable / Chef d'Atelier (`chef_atelier`)
*Véritable tour de contrôle opérationnelle pour le pilotage de la performance.*
- **Cockpit Temps Réel** : Suivi des volumes totaux produits, des cadences et du taux de qualité global du jour.
- **Équilibrage de Ligne & Synchronisation Amont/Aval** :
  - Comparaison directe entre postes amont (ex: **OP7 Injection Coque**) et postes aval (ex: **OP9 Assemblage Clipsage**).
  - Évaluation dynamique de l'en-cours intermédiaire (**WIP - Work In Progress**).
  - **Alerte Goulot d'Étranglement** : Détection automatique des ruptures de flux (si OP9 > OP7 = risque de rupture amont ; si OP7 >> OP9 = accumulation excessive d'en-cours).
- **Matrice de Traçabilité Globale** : Tableau exhaustif consolidant chaque heure, chaque opérateur, chaque poste, avec statut de validation (`Brouillon`, `Validé`, `Verrouillé`).
- **Scorecard 5 Piliers MES** : Visualisation synthétique des 5 dimensions Lean validées ci-dessous.
- **Génération du Rapport Officiel** : Téléchargement du classeur Excel multi-feuilles validé.

### 3. Vue Contrôle Qualité Modulaire (OP7, OP9 et postes personnalisés)
*Chaque poste qualité dispose d'un espace de travail épuré et dédié à ses pièces.*
- **OP7 - Injection Plastique** : Contrôle des défauts de moulage (retassures, traces de brûlure, bavures, matière manquante, rayures matière première).
- **OP9 - Assemblage & Clipsage** : Contrôle des défauts de montage (défaut de clipsage, jeu d'assemblage hors tolérance, vissage non conforme, câble pincé).
- **Postes Qualité Additionnels** : Si l'administrateur crée un poste "Contrôle Réception", "OP12 Peinture" ou "Contrôle Final Emballage", un contrôleur assigné bénéficie immédiatement d'une interface adaptée avec la liste exacte des défauts configurés pour ce poste.
- **Saisie par Type de Défaut** : Décompte pièces conformes, rebuts et pièces retouchées avec validation de lot.

### 4. Vue Administrateur d'Atelier (`admin`)
*Permet d'adapter l'application à n'importe quelle configuration industrielle sans modifier le code.*
- **Gestion des Postes de Travail** : Création libre de postes (`OP7`, `OP9`, `OP12`, etc.) avec objectifs horaires personnalisés et takt time théorique.
- **Gestion des Types de Défauts** : Association dynamique d'un défaut à une opération spécifique et à une sévérité (`Mineur`, `Majeur`, `Critique`).
- **Gestion des Équipes & Horaires** : Configuration des tranches horaires (Matin, Après-midi, Nuit, VSD).
- **Gestion des Utilisateurs & Rôles** : Création des comptes opérateurs, contrôleurs qualité et chefs d'atelier.

---

## 📊 Piliers MES & Indicateurs Lean Validés

En conformité avec la grille de pilotage d'atelier validée, l'application intègre les indicateurs clés répartis sur **5 piliers fondamentaux** :

```
[X] Workforce Efficiency (Efficience de la Main-d'Œuvre)
[X] Planning & Scheduling Effectiveness (Efficacité de la Planification)
[X] Time to Delivery (Délais & En-cours)
[X] Product Quality (Qualité Produit)
[X] Safety (Sécurité au Poste)
```

---

### 1. Workforce Efficiency (Efficience de la Main-d'Œuvre)

#### A. Productivité Nette Opérateur (Net Operator Productivity)
- **Définition** : Mesure le nombre moyen de pièces conformes (bonnes) générées par heure travaillée de main-d'œuvre directe.
- **Formule mathématique** :
  $$\text{Productivité Nette} = \frac{\sum \text{Pièces Bonnes Réalisées}}{\sum \text{Heures Travaillées Effectives}} \quad [\text{pièces/heure}]$$
- **Méthode de mesure** : Calculé par opérateur et consolidé par poste sur chaque vacation.
- **Mode de collecte** : Données collectées via la *Grille de Saisie Horaire de Production* (somme des `good_qty` divisée par le nombre de créneaux saisis).

#### B. Taux de Performance Ligne (Labor Cadence Adherence)
- **Définition** : Rapport entre la cadence réelle observée et la cadence standard théorique du poste.
- **Formule mathématique** :
  $$\text{Performance Cadence} = \frac{\text{Cadence Réelle}}{\text{Cadence Cible (Standard)}} \times 100 = \frac{\text{Total Produit} / \text{Heures}}{\text{Target Horaire}} \times 100$$
- **Mode de collecte** : Comparaison entre la saisie opérateur (`total_produced`) et la cible paramétrée dans la table `stations.target_per_hour`.

---

### 2. Planning & Scheduling Effectiveness (Efficacité du Planning)

#### A. Taux d'Atteinte du Programme (Schedule Attainment / Production Attainment)
- **Définition** : Pourcentage de réalisation du volume planifié pour l'équipe ou la journée.
- **Formule mathématique** :
  $$\text{Taux d'Atteinte} = \frac{\text{Volume Réel Produit}}{\text{Volume Prévu (Programme OF)}} \times 100 \quad [\%]$$
- **Interprétation Lean** :
  - $< 90\%$ : Sous-production (alerte arrêt, rupture amont ou micro-pannes).
  - $90\% - 105\%$ : Ligne sous contrôle et flux tiré régulier.
  - $> 110\%$ : Risque de surproduction (gaspillage Muda selon le Lean).
- **Mode de collecte** : Saisi au niveau de la configuration du shift ou calculé par $\text{Cible horaire} \times \text{Nombre d'heures du shift}$.

#### B. Écart de Planification (Schedule Variance)
- **Définition** : Nombre net de pièces d'écart par rapport au plan prévisionnel.
- **Formule** : $\Delta = \text{Volume Produit} - \text{Volume Prévu}$.

---

### 3. Time to Delivery (Temps de Cycle & En-cours / WIP)

#### A. Adhérence au Takt Time (Takt Time Adherence)
- **Définition** : Rythme théorique imposé par la demande client vs cadence réelle du poste.
- **Formule mathématique** :
  $$\text{Takt Time Théorique} = \frac{\text{Temps d'ouverture disponible (secondes)}}{\text{Demande client (pièces)}} = \frac{3600}{\text{Cible Horaire}} \quad [\text{s/pièce}]$$
  $$\text{Cycle Time Réel Moyen} = \frac{\text{Heures d'ouverture effectives} \times 3600}{\text{Pièces Bonnes Produites}} \quad [\text{s/pièce}]$$
- **Mode de collecte** : Dérivé de la table `stations.target_per_hour` et des volumes saisis.

#### B. En-cours Intermédiaire & Équilibrage Ligne (WIP Inter-Stations)
- **Définition** : Quantité de pièces stockées temporairement dans le tampon (buffer) entre deux étapes du process (ex: entre OP7 Injection et OP9 Assemblage).
- **Formule mathématique** :
  $$\text{WIP (En-cours)} = \sum \text{Bonnes OP7 Amont} - \sum \text{Produit OP9 Aval}$$
- **Indicateur de Goulot (Bottleneck Indicator)** :
  - $\text{WIP} > \text{Seuil Maxi}$ : L'OP9 est le goulot d'étranglement (l'OP7 sature le tampon).
  - $\text{WIP} < 0$ : L'OP7 est le goulot d'étranglement (l'OP9 est affamé et en rupture d'approvisionnement).
- **Mode de collecte** : Calculé automatiquement en temps réel par comparaison des tables de production OP7 et OP9 sur la date sélectionnée.

---

### 4. Product Quality (Qualité Produit)

#### A. Rendement Premier Coup (First Pass Yield - FPY)
- **Définition** : Proportion de pièces conformes dès la première tentative, sans retouche ni démontage.
- **Formule mathématique** :
  $$\text{FPY} = \frac{\text{Total Produit} - (\text{Rebuts Définitifs} + \text{Pièces Retouchées})}{\text{Total Produit}} \times 100 \quad [\%]$$
- **Mode de collecte** : Calculé directement à partir des saisies qualité de chaque station (`quality_defects`).

#### B. Taux de Rebut (Scrap Rate)
- **Définition** : Pourcentage de pièces jetées ou renvoyées au broyage matière.
- **Formule mathématique** :
  $$\text{Taux de Rebut} = \frac{\text{Quantité Rejetée}}{\text{Quantité Totale Traitée}} \times 100 \quad [\%]$$

#### C. Taux de Retouche (Rework Rate)
- **Définition** : Pourcentage de pièces nécessitant une intervention manuelle corrective avant d'être acceptées.
- **Formule mathématique** :
  $$\text{Taux de Retouche} = \frac{\text{Quantité Retouchée}}{\text{Quantité Totale Traitée}} \times 100 \quad [\%]$$

#### D. Analyse de Pareto des Défauts (Règle 80/20)
- **Définition** : Classement décroissant des modes de défaillance avec pourcentage cumulé.
- **Formule** : $\text{\% Cumulé}_k = \frac{\sum_{i=1}^k \text{Rebuts}_i}{\text{Total Rebuts}} \times 100$.
- **Mode de collecte** : Consolidation dynamique des défauts enregistrés par les contrôleurs qualité.

---

### 5. Safety (Sécurité au Travail)

#### A. Jours Consécutifs Sans Accident avec Arrêt (Days Without Lost-Time Injury)
- **Définition** : Compteur d'exposition au risque et d'excellence sécurité de l'atelier.
- **Formule** : Date du jour $-$ Date du dernier incident déclaré.
- **Mode de collecte** : Paramétrable et suivi au niveau de la fiche atelier `workshops.safety_days_count`.

#### B. Arrêts de Ligne pour Cause Sécurité (Safety-Related Stops)
- **Définition** : Nombre d'arrêts d'urgence ou d'interruptions de flux déclenchés par une anomalie de sécurité machine ou ergonomique.

---

## 🛠️ Configuration Dynamique de l'Atelier

L'application ne fige aucun poste dans le code source :
1. **Ajout d'un nouveau poste** : Rendez-vous dans **Configuration > Postes de travail**. Saisissez le code (ex: `OP12`), le nom (ex: *Contrôle Aspect Final*), l'opération, la cible horaire et l'ordre d'affichage.
2. **Création des défauts associés** : Dans **Configuration > Types de défauts**, ajoutez les défauts spécifiques (ex: *Rayure packaging*, *Poussière sous film*) en les associant à ce poste.
3. **Création d'un profil dédié** : Créez un utilisateur avec le rôle `controleur_op12`. Lorsqu'il se connectera, il verra exclusivement la station qui lui est attribuée.

---

## 📑 Structure de l'Export Excel Professionnel

L'export Excel généré via la bibliothèque `exceljs` comprend **8 feuilles spécialisées + 1 page de couverture** :

| N° | Onglet Excel | Contenu & Structure |
|---|---|---|
| 0 | **Couverture** | Date d'extraction, atelier, version du logiciel, résumé exécutif et métadonnées. |
| 1 | **1. Saisies Horaires** | Journal brut horodaté des saisies (Date, Shift, Heure, Poste, Opérateur, Produit, Rejeté, Bon, Statut). |
| 2 | **2. Production Journalière** | Consolidation par jour et par équipe. |
| 3 | **3. Production par Poste** | Synthèse des volumes et des cadences par station de travail. |
| 4 | **4. Défauts OP7** | Détail des non-conformités d'injection plastique (retassures, brûlures, bavures). |
| 5 | **5. Défauts OP9** | Détail des non-conformités d'assemblage (clipsage, jeu, vissage). |
| 6 | **6. Pareto Défauts** | Tableau de classement décroissant, part relative et pourcentage cumulé (80/20). |
| 7 | **7. KPIs** | Tableau de bord des **5 Piliers MES** : Workforce Efficiency, Planning, Time to Delivery, Quality, Safety. |
| 8 | **8. Configuration** | Dictionnaire des postes, des équipes, des cibles et des types de défauts paramétrés. |

---

## 🚀 Installation & Démarrage

### 1. Prérequis
- **Node.js** >= 18.x
- **npm** >= 9.x

### 2. Démarrage du Serveur Backend (Port 3001)
```powershell
cd server
npm install
npm run dev
```

### 3. Démarrage du Client Frontend (Port 5173)
```powershell
cd client
npm install
npm run dev
```

### 4. Connexion initiale
Ouvrez votre navigateur sur : **`http://localhost:5173`**
- **Identifiant** : `admin`
- **Mot de passe** : `admin123`

---

*Conçu pour l'excellence opérationnelle et le déploiement Lean en plasturgie et assemblage électronique.*
