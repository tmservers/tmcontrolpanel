import {
  type WatchdogSettings,
  watchdogSettingsSchema,
} from "@tmcontrolpanel/shared";
import { z } from "zod";

type TargetField = "hetznerProjectId" | "hetznerServerId" | "tmServerNumber";
type NumberField = Exclude<
  keyof WatchdogSettings,
  "enabled" | "action" | TargetField
>;

// Inputs hold "" while empty
export type WatchdogFormValues = Pick<WatchdogSettings, "enabled" | "action"> &
  Record<NumberField, number | ""> & {
    hetznerProjectId: string;
    hetznerServerId: number | "";
    tmServerNumber: number | "";
  };

const emptyTargetsAsNull = z.preprocess((input) => {
  const values = input as WatchdogFormValues;
  return {
    ...values,
    hetznerProjectId: values.hetznerProjectId || null,
    hetznerServerId: values.hetznerServerId || null,
    tmServerNumber: values.tmServerNumber || null,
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
  tmServerNumber: settings.tmServerNumber ?? "",
});
