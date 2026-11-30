# Workflow de recrutement — Profiler

Le workflow est appliqué **par la base de données** (`private.stage_transition_allowed`, trigger `aa_enforce_stage`) :
une transition non prévue est refusée, quel que soit le chemin (interface, actions groupées, API).
L'interface (`src/lib/workflow.ts`) ne propose que les actions autorisées depuis l'étape actuelle.

## Statuts

| Statut | Type | Signification |
|---|---|---|
| Nouveau | en cours | Candidature reçue, pas encore étudiée |
| Présélectionné | en cours | Candidature retenue après étude du dossier |
| Entretien | en cours | Entretien planifié ou passé |
| Offre | en cours | Entretien concluant, proposition faite au candidat |
| **Embauché** | **final** | Offre acceptée |
| **Refusé** | **final** | Candidature close, avec un motif |
| Vivier | réserve | Profil gardé pour de futurs postes ; réactivable |

Motifs de refus : *candidature non retenue*, *entretien non concluant*, *offre déclinée par le candidat*,
*désistement du candidat*, *poste pourvu*. Sans choix explicite, le motif est déduit de l'étape quittée.

## Transitions

| # | Statut de départ | Action ou condition | Statut suivant |
|---|---|---|---|
| 1 | *(réception)* | Candidature à une offre (site carrières ou ajout manuel) | Nouveau |
| 2 | *(réception)* | Candidature spontanée, ou ajout sans offre | Vivier |
| 3 | Nouveau | Candidature retenue | Présélectionné |
| 4 | Nouveau | Entretien planifié directement | Entretien |
| 5 | Nouveau | Candidature non retenue | Refusé (*non retenue*) |
| 6 | Présélectionné | Entretien planifié | Entretien |
| 7 | Présélectionné | Non retenu après étude | Refusé (*non retenue*) |
| 8 | Entretien | Entretien concluant | Offre |
| 9 | Entretien | Entretien non concluant | Refusé (*entretien non concluant*) |
| 10 | Offre | Offre acceptée | **Embauché** |
| 11 | Offre | Offre refusée par le candidat | Refusé (*offre déclinée*) |
| 12 | Nouveau, Présélectionné, Entretien, Offre | Désistement du candidat | Refusé (*désistement*) |
| 13 | Nouveau, Présélectionné, Entretien, Offre | Profil intéressant, mais pas pour ce poste | Vivier |
| 14 | Nouveau, Présélectionné, Entretien, Offre | Clôture de l'offre (poste pourvu) | Vivier **ou** Refusé (*poste pourvu*) |
| 15 | Vivier | Réactivation : choix d'une offre en cours | Nouveau (sur cette offre) |

Toute autre transition est refusée. En particulier :

- **Embauché** : ne change plus d'étape, ne peut être ni déplacé ni mis au vivier. Le candidat porte le badge
  « Déjà embauché » s'il postule ailleurs et n'est plus proposé depuis le vivier.
- **Refusé** : statut final pour cette offre. Pour garder un profil, on choisit « Vivier » plutôt que « Refusé ».
- **Correction d'erreur** : un administrateur peut rouvrir un statut final (`reopen_application`) —
  Embauché → Offre, Refusé → étape précédente. L'action est inscrite au journal d'activité.

## Schéma

```mermaid
flowchart LR
  R1([Candidature à une offre]) --> N[Nouveau]
  R2([Candidature spontanée]) --> V[(Vivier)]
  N -->|retenue| P[Présélectionné]
  N -->|entretien direct| E[Entretien]
  P -->|entretien planifié| E
  E -->|concluant| O[Offre]
  O -->|acceptée| H[[Embauché]]
  N & P & E & O -->|non retenue · non concluant · offre déclinée · désistement · poste pourvu| X[[Refusé]]
  N & P & E & O -->|à garder| V
  V -->|réactivation sur une offre| N
```

## Fin d'un recrutement

1. **Date limite** (facultative) : au lendemain de la date, l'offre disparaît du site carrières et n'accepte plus de
   candidature ; le lien partagé affiche « candidatures closes » avec un lien vers les autres postes et la
   candidature spontanée. L'offre reste consultable et traitable en interne.
2. **Offre pourvue** : quand le nombre d'embauches atteint le nombre de postes, ou la date limite est passée, la page de
   l'offre propose « Clôturer le recrutement ».
3. **Clôture** : chaque candidat encore en cours va au **vivier** (pré-sélectionnés : profils retenus ou bien notés)
   ou est **refusé** (motif *poste pourvu*). L'offre est **archivée** : retirée des listes en cours, consultable en
   lecture seule, réactivable par « Désarchiver ».
4. **E-mails (facultatifs)** : un message groupé aux candidats non retenus, et un autre à tous ceux qui ont atteint
   l'étape Entretien, à partir des modèles d'e-mail (adresses en copie cachée, par lots de 40).
