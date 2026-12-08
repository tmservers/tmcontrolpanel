import {
  type WatchdogSettings,
  watchdogSettingsSchema,
} from "@tmcontrolpanel/shared";
import { z } from "zod";

type TargetField =
  | "hetznerProjectId"
  | "hetznerServerId"
  | "cloudServerId"
  | "tmServerNumber";
type NumberField = Exclude<
  keyof WatchdogSettings,
  "enabled" | "action" | TargetField
>;

// Inputs hold "" while empty
export type WatchdogFormValues = Pick<WatchdogSettings, "enabled" | "action"> &
  Record<NumberField, number | ""> & {
    hetznerProjectId: string;
    hetznerServerId: number | "";
    cloudServerId: string;
    tmServerNumber: number | "";
  };

const emptyTargetsAsNull = z.preprocess((input) => {
  const values = input as WatchdogFormValues;
  return {
    ...values,
    hetznerProjectId: values.hetznerProjectId || null,
    hetznerServerId: values.hetznerServerId || null,
    cloudServerId: values.cloudServerId?.trim() || null,
    // 0 is the first server on a machine
    tmServerNumber:
      values.tmServerNumber === "" || values.tmServerNumber == null
        ? null
        : values.tmServerNumber,
  };
}, watchdogSettingsSchema);

// preprocess types its input as unknown, which the form resolver can't use
export const watchdogFormSchema = emptyTargetsAsNull as z.ZodEffects<
  z.ZodTypeAny,
  WatchdogSettings,
  WatchdogFormValues
>;

export const toFormValues = (
  settings: WatchdogSettings,
): WatchdogFormValues => ({
  ...settings,
  hetznerProjectId: settings.hetznerProjectId ?? "",
  hetznerServerId: settings.hetznerServerId ?? "",
  cloudServerId: settings.cloudServerId ?? "",
  tmServerNumber: settings.tmServerNumber ?? "",
});
