/** Erreur métier : porte le statut HTTP et un message affichable tel quel à l'utilisateur. */
export class AppError extends Error {
  override readonly name = 'AppError';
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string, options?: ErrorOptions) {
    super(message, options);
    this.status = status;
    this.code = code;
  }
}

export const unauthorized = (): AppError =>
  new AppError(401, 'unauthorized', 'Tu dois choisir un pseudo pour continuer.');

export const notFound = (what: string): AppError => new AppError(404, 'not_found', `${what} introuvable.`);

export const forbidden = (message: string): AppError => new AppError(403, 'forbidden', message);

export const conflict = (message: string): AppError => new AppError(409, 'conflict', message);

/** Texte de partage illisible : le message est montré dans l'aperçu. */
export class ShareParseError extends Error {
  override readonly name = 'ShareParseError';
}
