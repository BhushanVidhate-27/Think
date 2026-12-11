import type { HostAdapter, HostConfig, McpServerDef, SyncReport } from '@think/core';
import { ThinkError } from '@think/core';

/** Desired state: the set of MCP servers that should exist in every host. */
export interface DesiredState {
  servers: McpServerDef[];
}

function fingerprint(def: McpServerDef): string {
  return JSON.stringify(def.transport, Object.keys(def.transport).sort());
}

function fingerprintsMatch(a: McpServerDef, b: McpServerDef): boolean {
  return fingerprint(a) === fingerprint(b);
}

/**
 * Compute and apply the minimal set of writes to bring one host to desired
 * state. Servers not in `desired` are left alone — we never delete config we
 * did not create, unless it was explicitly listed in `managed`.
 */
export async function reconcileHost(
  host: HostAdapter,
  desired: DesiredState,
  opts: { dryRun?: boolean; managed?: string[] } = {},
): Promise<SyncReport> {
  const report: SyncReport = {
    host: host.id,
    label: host.label,
    detected: false,
    added: [],
    updated: [],
    removed: [],
    unchanged: [],
    errors: [],
  };

  const detected = await host.detect();
  report.detected = detected;
  if (!detected) return report;

  let current: HostConfig;
  try {
    current = await host.readConfig();
  } catch (err) {
    report.errors.push(toErr(err));
    return report;
  }

  for (const want of desired.servers) {
    const have = current.servers[want.name];
    if (!have) {
      report.added.push(want.name);
      if (!opts.dryRun) {
        try {
          await host.writeServer(want);
        } catch (err) {
          report.errors.push(toErr(err));
        }
      }
      continue;
    }
    if (fingerprintsMatch(have, want)) {
      report.unchanged.push(want.name);
      continue;
    }
    report.updated.push(want.name);
    if (!opts.dryRun) {
      try {
        await host.writeServer(want);
      } catch (err) {
        report.errors.push(toErr(err));
      }
    }
  }

  // Only remove servers we are explicitly responsible for.
  for (const name of opts.managed ?? []) {
    if (desired.servers.some((s) => s.name === name)) continue;
    if (!(name in current.servers)) continue;
    report.removed.push(name);
    if (!opts.dryRun) {
      try {
        await host.removeServer(name);
      } catch (err) {
        report.errors.push(toErr(err));
      }
    }
  }

  return report;
}

/** Probe every host in parallel. Never throws on a single host failing. */
export async function detectAll(hosts: HostAdapter[]): Promise<Array<{ host: HostAdapter; detected: boolean }>> {
  return Promise.all(
    hosts.map(async (host) => {
      try {
        return { host, detected: await host.detect() };
      } catch {
        return { host, detected: false };
      }
    }),
  );
}

export async function syncAll(
  hosts: HostAdapter[],
  desired: DesiredState,
  opts: { dryRun?: boolean; managed?: string[] } = {},
): Promise<SyncReport[]> {
  const reports: SyncReport[] = [];
  for (const host of hosts) {
    reports.push(await reconcileHost(host, desired, opts));
  }
  return reports;
}

function toErr(err: unknown): { code: string; message: string } {
  if (err instanceof ThinkError) return { code: err.code, message: err.message };
  const message = err instanceof Error ? err.message : String(err);
  return { code: 'UNKNOWN', message };
}