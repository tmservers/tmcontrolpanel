import {
  isApiVersionAtLeast,
  parseUiModules,
  toResetPropertiesPayload,
  toSetPropertiesPayload,
  UI_MODULES_MIN_API_VERSION,
  type ScriptName,
  type UiModuleOverride,
  type UiModulesApplyResult,
  type UiModulesState,
} from "@tmcontrolpanel/shared";
import { errorMessage } from "../errors";
import type { GbxConnection } from "../gbx/connection";
import type { Logger } from "../logger";
import type { Clock, UiModuleRepository } from "../ports";

const PROPERTIES_CALLBACK = "Common.UIModules.Properties";
const API_VERSION_CALLBACK = "XmlRpc.ApiVersion";
const SCRIPT_CALLBACKS = new Set([PROPERTIES_CALLBACK, API_VERSION_CALLBACK]);
const RESPONSE_PREFIX = "tmcp-ui-";
const REQUEST_TIMEOUT_MS = 3000;

export interface UiModulesDeps {
  serverId: string;
  gbx: GbxConnection;
  clock: Clock;
  log: Logger;
  repository?: UiModuleRepository;
}

interface Pending {
  callback: string;
  resolve: (payload: Record<string, unknown> | null) => void;
  timer: unknown;
}

// Reads, sets and resets the mode's built-in UI modules and reapplies the saved layout
export class UiModules {
  private readonly pending = new Map<string, Pending>();
  private sequence = 0;
  // undefined until asked for this session; null when the mode didn't answer
  private apiVersion: string | null | undefined;

  constructor(private readonly deps: UiModulesDeps) {}

  // Takes the raw callback stream; returns true when it answered one of our requests
  handleCallback(method: string, data: unknown): boolean {
    if (method !== "ManiaPlanet.ModeScriptCallbackArray") return false;
    if (!Array.isArray(data) || !SCRIPT_CALLBACKS.has(data[0])) return false;

    let payload: unknown;
    try {
      const text = Array.isArray(data[1]) ? data[1][0] : data[1];
      payload = typeof text === "string" ? JSON.parse(text) : text;
    } catch {
      return false;
    }
    if (!payload || typeof payload !== "object") return false;

    const responseId = (payload as { responseid?: unknown }).responseid;
    if (typeof responseId !== "string") return false;
    const pending = this.pending.get(responseId);
    if (!pending || pending.callback !== data[0]) return false;

    this.settle(responseId, payload as Record<string, unknown>);
    return true;
  }

  // New session: the mode script and its API version may differ
  resetSession(): void {
    this.apiVersion = undefined;
    for (const id of [...this.pending.keys()]) this.settle(id, null);
  }

  // A different mode script can have another API version
  forgetApiVersion(): void {
    this.apiVersion = undefined;
  }

  async getState(): Promise<UiModulesState> {
    const script = await this.currentScript();
    const apiVersion = await this.getApiVersion();
    const empty = { supported: false, apiVersion, script, modules: [] };
    if (
      !apiVersion ||
      !isApiVersionAtLeast(apiVersion, UI_MODULES_MIN_API_VERSION)
    ) {
      return empty;
    }

    const payload = await this.request(
      "Common.UIModules.GetProperties",
      PROPERTIES_CALLBACK,
    );
    if (!payload) return empty;
    return {
      supported: true,
      apiVersion,
      script,
      modules: parseUiModules(payload.uimodules),
    };
  }

  // Applies when `script` is the running one; otherwise it waits for that script to load
  async apply(
    script: string,
    overrides: UiModuleOverride[],
  ): Promise<UiModulesApplyResult> {
    if ((await this.currentScript()) !== script) return { applied: false };
    if (!(await this.isSupported())) return { applied: false };
    if (overrides.length > 0) await this.setProperties(overrides);
    return { applied: true };
  }

  // No ids resets every module the mode has loaded
  async reset(script: string, ids: string[]): Promise<UiModulesApplyResult> {
    if ((await this.currentScript()) !== script) return { applied: false };
    const state = await this.getState();
    if (!state.supported) return { applied: false };

    const targets =
      ids.length > 0 ? ids : state.modules.map((module) => module.id);
    if (targets.length > 0) {
      await this.deps.gbx.callScript(
        "Common.UIModules.ResetProperties",
        toResetPropertiesPayload(targets),
      );
    }
    return { applied: true };
  }

  // Connect, mode change and map start; failures are logged, never thrown
  async reapply(): Promise<void> {
    const { repository, serverId, log } = this.deps;
    if (!repository) return;
    try {
      const script = await this.currentScript();
      if (!script) return;
      const overrides = await repository.find(serverId, script);
      if (overrides.length === 0) return;
      if (!(await this.isSupported())) return;
      await this.setProperties(overrides);
    } catch (error) {
      log.warn(
        { err: errorMessage(error) },
        "Could not reapply the HUD layout",
      );
    }
  }

  private async isSupported(): Promise<boolean> {
    const version = await this.getApiVersion();
    return (
      !!version && isApiVersionAtLeast(version, UI_MODULES_MIN_API_VERSION)
    );
  }

  private async getApiVersion(): Promise<string | null> {
    if (this.apiVersion !== undefined) return this.apiVersion;
    const payload = await this.request(
      "XmlRpc.GetApiVersion",
      API_VERSION_CALLBACK,
    );
    const version =
      typeof payload?.version === "string" ? payload.version : null;
    // A timeout is not cached, so a mode that was still loading gets asked again
    if (version) this.apiVersion = version;
    return version;
  }

  private async currentScript(): Promise<string> {
    const name = await this.deps.gbx.call<ScriptName>("GetScriptName");
    return name?.CurrentValue ?? "";
  }

  private async setProperties(overrides: UiModuleOverride[]): Promise<void> {
    await this.deps.gbx.callScript(
      "Common.UIModules.SetProperties",
      toSetPropertiesPayload(overrides),
    );
  }

  // Triggers a mode script method and waits for its callback with our response id
  private async request(
    method: string,
    callback: string,
  ): Promise<Record<string, unknown> | null> {
    const id = `${RESPONSE_PREFIX}${++this.sequence}`;
    const { clock } = this.deps;
    const result = new Promise<Record<string, unknown> | null>((resolve) => {
      const timer = clock.setTimeout(
        () => this.settle(id, null),
        REQUEST_TIMEOUT_MS,
      );
      this.pending.set(id, { callback, resolve, timer });
    });
    try {
      await this.deps.gbx.callScript(method, id);
    } catch (error) {
      this.settle(id, null);
      throw error;
    }
    return result;
  }

  private settle(id: string, payload: Record<string, unknown> | null): void {
    const pending = this.pending.get(id);
    if (!pending) return;
    this.pending.delete(id);
    this.deps.clock.clearTimeout(pending.timer);
    pending.resolve(payload);
  }
}
