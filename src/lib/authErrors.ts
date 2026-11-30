/** Supabase Auth renvoie ses messages en anglais : on traduit les plus courants. */
/** Message unique : ne révèle jamais si l'e-mail existe ou si seul le mot de passe est faux. */
export const INVALID_CREDENTIALS = 'Mot de passe ou email incorrect'

const MESSAGES: [RegExp, string][] = [
  [/invalid login credentials/i, INVALID_CREDENTIALS],
  [/email not confirmed/i, "Votre adresse e-mail n'est pas encore confirmée. Ouvrez le lien reçu par e-mail."],
  [/user already registered|already been registered/i, 'Un compte existe déjà avec cette adresse e-mail.'],
  [/password should be at least (\d+)/i, 'Le mot de passe doit contenir au moins $1 caractères.'],
  [/password is known to be weak|weak password|pwned/i, 'Ce mot de passe est trop faible ou déjà apparu dans une fuite de données. Choisissez-en un autre.'],
  [/new password should be different/i, "Le nouveau mot de passe doit être différent de l'ancien."],
  [/unable to validate email address|invalid format/i, 'Adresse e-mail invalide.'],
  [/rate limit|too many requests|for security purposes, you can only request/i, 'Trop de tentatives. Patientez quelques instants puis réessayez.'],
  [/signups not allowed|signup is disabled/i, 'Les inscriptions sont désactivées.'],
  [/database error saving new user/i, "Impossible de créer le compte (invitation invalide ou expirée ?)."],
  [/failed to fetch|network/i, 'Connexion au serveur impossible. Vérifiez votre connexion internet.'],
]

export function authError(message: string) {
  for (const [re, fr] of MESSAGES) {
    const m = message.match(re)
    if (m) return fr.replace('$1', m[1] ?? '')
  }
  return message
}
