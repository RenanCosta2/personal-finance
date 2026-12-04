import { z } from 'zod';
import { uuidSchema } from '../../lib/zod.js';

export const statementIdParamsSchema = z.object({
  statementId: uuidSchema,
});
