const { z } = require("zod");
const { OBJECT_ID_REGEX } = require("../../utils/mongo");

const sendInviteSchema = z.object({
  tenant_email: z.string().trim().email("A valid tenant email is required"),
  unit_id: z.string().trim().regex(OBJECT_ID_REGEX, "Valid unit_id is required"),
  deposit: z.coerce
    .number()
    .min(0, "Deposit cannot be negative")
    .optional()
    .default(0),
  move_in_date: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "move_in_date must be in YYYY-MM-DD format"),
  message: z.string().trim().max(1000, "Message is too long").optional().nullable(),
});

module.exports = { sendInviteSchema };
