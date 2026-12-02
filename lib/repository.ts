import "server-only";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";
import postgres from "postgres";
import {
  get,
  head,
  put,
  BlobNotFoundError,
  BlobPreconditionFailedError,
} from "@vercel/blob";
import type { Snapshot } from "./model";
import { seed, upgradeDemoPayments } from "./seed";
import {
  SCHOOL_TENANT,
  pruneMeetupLocations,
  upgradeSnapshot,
} from "./office-model";

export interface SchoolRepository {
  read(): Promise<Snapshot>;
  transact<T>(operation: (s: Snapshot) => T): Promise<T>;
}
export const demoMode = process.env.PISTE_DEMO !== "false";
const demo = demoMode;
const tenant = SCHOOL_TENANT + (demo ? "" : ":live");
const hosted = process.env.VERCEL === "1";
const filename = hosted
  ? join(tmpdir(), "skioffice-demo.json")
  : process.env.PISTE_DATA_FILE ||
    join(process.cwd(), ".piste", demo ? "demo.json" : "school.json");
const shared = globalThis as typeof globalThis & {
  pisteFileQueue?: Promise<unknown>;
};
let initial: Snapshot | undefined;
const initialSnapshot = () => structuredClone((initial ??= seed(demo)));
const restoreSnapshot = (s: Snapshot) => upgradeDemoPayments(upgradeSnapshot(s));
const file: SchoolRepository = {
  async read() {
    try {
      return restoreSnapshot(
        JSON.parse(await readFile(filename, "utf8")) as Snapshot,
      );
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      return initialSnapshot();
    }
  },
  transact(operation) {
    const current = (shared.pisteFileQueue ?? Promise.resolve())
      .catch(() => undefined)
      .then(async () => {
        const s = await file.read();
        const result = operation(s);
        pruneMeetupLocations(s);
        await mkdir(dirname(filename), { recursive: true });
        const temporary = filename + "." + randomUUID() + ".tmp";
        await writeFile(temporary, JSON.stringify(s), "utf8");
        await rename(temporary, filename);
        return result;
      });
    shared.pisteFileQueue = current;
    return current;
  },
};
const databaseUrl = process.env.DATABASE_URL || process.env.POSTGRES_URL;
const database = databaseUrl
  ? postgres(databaseUrl, {
      max: 3,
      prepare: false,
      idle_timeout: 20,
      connect_timeout: 8,
    })
  : null;
let initialized: Promise<void> | undefined;
function postgresRepository(
  sql: NonNullable<typeof database>,
): SchoolRepository {
  function init() {
    initialized ??= (async () => {
      await sql`create table if not exists piste_demo_snapshots (tenant_id text primary key, state jsonb not null)`;
      const exists =
        await sql`select 1 from piste_demo_snapshots where tenant_id = ${tenant}`;
      if (!exists.length)
        await sql`insert into piste_demo_snapshots(tenant_id,state) values(${tenant},${sql.json(JSON.parse(JSON.stringify(seed(demo))))}) on conflict do nothing`;
    })().catch((error) => {
      initialized = undefined;
      throw error;
    });
    return initialized;
  }
  return {
    async read() {
      await init();
      const [row] = await sql<
        { state: Snapshot }[]
      >`select state from piste_demo_snapshots where tenant_id = ${tenant}`;
      return restoreSnapshot(row.state);
    },
    async transact(operation) {
      await init();
      return sql.begin(async (tx) => {
        const [row] = await tx<
          { state: Snapshot }[]
        >`select state from piste_demo_snapshots where tenant_id = ${tenant} for update`;
        const result = operation(restoreSnapshot(row.state));
        pruneMeetupLocations(row.state);
        await tx`update piste_demo_snapshots set state = ${tx.json(JSON.parse(JSON.stringify(row.state)))} where tenant_id = ${tenant}`;
        return result;
      });
    },
  };
}
// A read-write token, or the store a Vercel project is connected to through
// OIDC (the library finds the store and the identity token by itself).
const blobToken = process.env.BLOB_READ_WRITE_TOKEN || undefined;
const blobStore = !!(blobToken || process.env.BLOB_STORE_ID);
const blobPath =
  "piste/" + (process.env.VERCEL_ENV ?? "local") + "/" + tenant + ".json";
function blobRepository(token?: string): SchoolRepository {
  async function snapshot() {
    const blob = await get(blobPath, {
      access: "private",
      token,
      useCache: false,
    });
    if (!blob || blob.statusCode !== 200) return null;
    return restoreSnapshot(
      (await new Response(blob.stream).json()) as Snapshot,
    );
  }
  /** The stored ETag. A download's ETag can differ once the CDN compresses
   *  the file, and a write conditioned on it would never match. */
  async function version() {
    try {
      return (await head(blobPath, { token })).etag;
    } catch (error) {
      if (error instanceof BlobNotFoundError) return null;
      throw error;
    }
  }
  return {
    async read() {
      return (await snapshot()) ?? initialSnapshot();
    },
    async transact(operation) {
      for (let attempt = 0; attempt < 8; attempt++) {
        // Version first: if the file changes before the download, the
        // write below is refused and the whole step runs again.
        const etag = await version();
        const stored = etag ? await snapshot() : null;
        if (etag && !stored) continue;
        const state = stored ?? initialSnapshot();
        const result = operation(state);
        pruneMeetupLocations(state);
        try {
          await put(blobPath, JSON.stringify(state), {
            access: "private",
            token,
            contentType: "application/json",
            allowOverwrite: !!etag,
            ifMatch: etag ?? undefined,
          });
          return result;
        } catch (error) {
          if (
            !(error instanceof BlobPreconditionFailedError) &&
            (etag || !(await version()))
          )
            throw error;
          await new Promise((resolve) =>
            setTimeout(resolve, 15 + Math.random() * 35 * attempt),
          );
        }
      }
      throw new Error("Concurrent demo writes exceeded the retry limit.");
    },
  };
}
const unavailable: SchoolRepository = {
  async read() {
    throw new Error("A PostgreSQL connection is required for live bookings.");
  },
  async transact() {
    throw new Error("A PostgreSQL connection is required for live bookings.");
  },
};
export const repository = database
  ? postgresRepository(database)
  : !demo
    ? unavailable
    : blobStore
      ? blobRepository(blobToken)
      : file;
export const durability = database
  ? "postgres"
  : blobStore
    ? "blob"
    : hosted
      ? "temporary"
      : "local";
