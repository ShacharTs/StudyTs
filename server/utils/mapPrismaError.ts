interface MappedHttpError {
  status: number;
  message: string;
}

const PRISMA_ERRORS: Record<string, MappedHttpError> = {
  P2025: { status: 404, message: 'Resource not found' },
  P2002: { status: 409, message: 'Unique constraint violation' },
  P2003: { status: 409, message: 'Foreign key constraint violation' },
};

// Maps common Prisma known request error codes to HTTP status and clean messages.
export function mapPrismaError(err: unknown): MappedHttpError | null {
  if (typeof err !== 'object' || err === null || !('code' in err)) return null;
  const code = (err as { code: unknown }).code;
  return typeof code === 'string' && Object.hasOwn(PRISMA_ERRORS, code) ? { ...PRISMA_ERRORS[code] } : null;
}
