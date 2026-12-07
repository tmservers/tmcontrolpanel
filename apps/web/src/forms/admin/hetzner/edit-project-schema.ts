import { awsCredentialsInput } from "@/lib/admin-inputs";
import { z } from "zod";

const EditProjectFields = z.object({
  name: z.string().min(1, "Project name is required"),
  accessKeyId: z.string().optional(),
  secretAccessKey: z.string().optional(),
  apiTokens: z
    .array(z.string().min(1, "API Token is required"))
    .optional()
    .describe("List of API tokens for the project"),
  hetznerProjectUsers: z
    .array(
      z.object({
        userId: z.string().uuid("Please select the found user"),
        role: z.string().min(1, "Role is required"),
      }),
    )
    .optional()
    .describe("List of users in the project with their roles"),
});

export const EditProjectSchema = EditProjectFields.superRefine(
  (values, ctx) => {
    // Both empty keeps the stored key
    if (!values.accessKeyId?.trim() && !values.secretAccessKey?.trim()) return;
    for (const key of ["accessKeyId", "secretAccessKey"] as const) {
      const result = awsCredentialsInput.shape[key].safeParse(
        values[key] ?? "",
      );
      if (!result.success) {
        ctx.addIssue({
          code: "custom",
          path: [key],
          message: result.error.issues[0].message,
        });
      }
    }
  },
);

export type EditProjectSchemaType = z.infer<typeof EditProjectSchema>;
