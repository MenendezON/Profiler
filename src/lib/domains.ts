/**
 * Référentiel « Domaine » : le même pour les offres (openings.domain) et les candidats (applicants.domain).
 * Un sous-domaine est facultatif. Les valeurs sont stockées en texte : ajouter un domaine ici suffit.
 */
export const DOMAINS: { name: string; subdomains: string[] }[] = [
  { name: 'Administration et services généraux', subdomains: ['Assistanat de direction', 'Secrétariat', 'Accueil', 'Services généraux'] },
  { name: 'Achats et approvisionnement', subdomains: ['Achats', 'Approvisionnement', 'Gestion des fournisseurs'] },
  { name: 'Commercial et marketing', subdomains: ['Vente B2B', 'Vente B2C', 'Administration des ventes', 'Service client', 'Marketing'] },
  { name: 'Communication', subdomains: ['Communication interne', 'Communication externe', 'Communication digitale'] },
  { name: 'Direction', subdomains: ['Direction générale', 'Direction de site', 'Direction de département'] },
  { name: 'Finance et comptabilité', subdomains: ['Comptabilité', 'Contrôle de gestion', 'Trésorerie', 'Audit interne', 'Fiscalité'] },
  { name: 'Ingénierie et méthodes', subdomains: ['Méthodes', "Bureau d'études", 'Industrialisation', 'Génie civil'] },
  { name: 'Juridique', subdomains: ['Droit des affaires', 'Droit social', 'Conformité', 'Contrats'] },
  { name: 'Logistique et supply chain', subdomains: ['Magasin et stocks', 'Transport', 'Transit et douane', 'Planification'] },
  { name: 'Maintenance', subdomains: ['Électromécanique', 'Maintenance mécanique', 'Maintenance électrique', 'Automatisme'] },
  { name: 'Production', subdomains: ['Soudure et chaudronnerie', 'Usinage', 'Conduite de ligne', 'Encadrement de production', 'Peinture et traitement de surface'] },
  { name: 'Projets et suivi-évaluation', subdomains: ['Gestion de projet', 'Suivi-évaluation', 'Gestion des données'] },
  { name: 'QHSE', subdomains: ['Qualité', 'Sécurité', 'Hygiène', 'Environnement'] },
  { name: 'Ressources humaines', subdomains: ['Recrutement', 'Administration du personnel et paie', 'Formation', 'Relations sociales'] },
  { name: 'Santé', subdomains: ['Médecine du travail', 'Infirmerie'] },
  { name: "Technologies de l'information", subdomains: ['Support informatique', 'Réseaux et télécoms', 'Systèmes et infrastructure', 'Développement logiciel', 'Données et BI', 'Cybersécurité', 'ERP'] },
  { name: 'Autre', subdomains: [] },
]

export interface DomainValue { domain: string; subdomain: string }

export const domainLabel = (v: Partial<DomainValue> | null | undefined) =>
  v?.domain ? (v.subdomain ? `${v.domain} › ${v.subdomain}` : v.domain) : ''

/** Lower case, no accents: "Électromécanique" → "electromecanique". */
export const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()
