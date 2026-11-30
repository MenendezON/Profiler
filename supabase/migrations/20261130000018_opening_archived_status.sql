-- 18. Nouveau statut d'offre « Archivée » (offre pourvue et clôturée, consultable en interne).
-- Ajouté seul : une valeur d'enum ne peut pas être utilisée dans la transaction qui la crée.
alter type public.opening_status add value if not exists 'archived';
