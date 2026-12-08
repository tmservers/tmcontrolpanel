import { awsCredentialsInput } from "@/lib/admin-inputs";
import { isAwsProvider, PROJECT_PROVIDERS } from "@/lib/cloud/types";
import { z } from "zod";

const AddProjectFields = z.object({
  name: z.string().min(1, "Project name is required"),
  provider: z.enum(PROJECT_PROVIDERS),
  region: z.string().optional(),
  accessKeyId: z.string().optional(),
  secretAccessKey: z.string().optional(),
  apiTokens: z
    .array(z.string())
    .optional()
    .describe("List of API tokens for the project"),
  cloudProjectUsers: z
    .array(
      z.object({
        userId: z.string().uuid("Please select the found user"),
        role: z.string().min(1, "Role is required"),
      }),
    )
    .optional()
    .describe("List of users in the project with their roles"),
});

export const AddProjectSchema = AddProjectFields.superRefine((values, ctx) => {
  // Checked here, so hidden token rows never block another provider
  if (values.provider === "hetzner") {
    values.apiTokens?.forEach((token, index) => {
      if (token) return;
      ctx.addIssue({
        code: "custom",
        path: ["apiTokens", index],
        message: "API token is required",
      });
    });
  }
  if (!isAwsProvider(values.provider)) return;
  if (!values.region) {
    ctx.addIssue({
      code: "custom",
      path: ["region"],
      message: "Region is required",
    });
  }
  for (const key of ["accessKeyId", "secretAccessKey"] as const) {
    const result = awsCredentialsInput.shape[key].safeParse(values[key] ?? "");
    if (!result.success) {
      ctx.addIssue({
        code: "custom",
        path: [key],
        message: result.error.issues[0].message,
      });
    }
  }
});

export type AddProjectSchemaType = z.infer<typeof AddProjectSchema>;
