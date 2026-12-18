// Only use public, developer-authored messages here.
export default class AppError extends Error {
  constructor(readonly statusCode: number, message: string) {
    super(message);
  }
}
