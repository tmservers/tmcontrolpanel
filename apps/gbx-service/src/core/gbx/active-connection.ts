import { AppError } from "../errors";
import type { GbxCall, GbxConnection, GbxSession } from "./connection";

// Called after a call succeeded, whoever made it (panel, plugin or chat command)
export type GbxCallObserver = (method: string, params: unknown[]) => void;

// Stable GbxConnection for collaborators while the underlying session comes and goes
export class ActiveConnection implements GbxConnection {
  constructor(
    private readonly current: () => GbxSession | null,
    private readonly observe?: GbxCallObserver,
  ) {}

  private notify(method: string, params: unknown[]): void {
    try {
      this.observe?.(method, params);
    } catch {
      // An observer must never fail the call it watches
    }
  }

  private require(): GbxSession {
    const session = this.current();
    if (!session) {
      throw new AppError("ServerNotConnected", "Server is not connected");
    }
    return session;
  }

  call<T = any>(method: string, ...params: unknown[]): Promise<T> {
    try {
      const result = this.require().call<T>(method, ...params);
      if (!this.observe) return result;
      return result.then((value) => {
        this.notify(method, params);
        return value;
      });
    } catch (error) {
      return Promise.reject(error);
    }
  }

  callScript<T = any>(method: string, ...params: unknown[]): Promise<T> {
    try {
      return this.require().callScript<T>(method, ...params);
    } catch (error) {
      return Promise.reject(error);
    }
  }

  multicall(calls: GbxCall[]): Promise<unknown[]> {
    try {
      const result = this.require().multicall(calls);
      if (!this.observe) return result;
      return result.then((values) => {
        // A failed entry comes back as a fault object instead of a value
        calls.forEach(([method, ...params], i) => {
          const value = values[i] as { faultCode?: unknown } | undefined;
          if (value?.faultCode === undefined) this.notify(method, params);
        });
        return values;
      });
    } catch (error) {
      return Promise.reject(error);
    }
  }

  // Dropped while disconnected; manialink cleanup after a lost connection must not throw
  send(method: string, ...params: unknown[]): void {
    this.current()?.send(method, ...params);
  }
}
