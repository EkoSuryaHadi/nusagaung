declare module "pg" {
  export interface ClientConfig {
    host?: string;
    port?: number;
    database?: string;
    user?: string;
    password?: string;
    connectionString?: string;
    connectionTimeoutMillis?: number;
    ssl?: boolean | { rejectUnauthorized?: boolean };
  }

  export interface QueryResult {
    rows: Record<string, unknown>[];
    fields: { name: string }[];
    rowCount: number | null;
  }

  export interface QueryConfig {
    text: string;
    values?: unknown[];
    rowMode?: "array";
    types?: { getTypeParser: (oid: number, format?: "text" | "binary") => (value: string) => unknown };
  }

  interface Queryable {
    query(sql: string | QueryConfig, params?: unknown[]): Promise<any>;
  }

  export class Client implements Queryable {
    constructor(config?: ClientConfig);
    connect(): Promise<void>;
    query(sql: string | QueryConfig, params?: unknown[]): Promise<any>;
    end(): Promise<void>;
  }

  export interface PoolClient extends Queryable {
    release(err?: Error | boolean): void;
  }

  export class Pool implements Queryable {
    constructor(config?: ClientConfig & { max?: number; idleTimeoutMillis?: number });
    connect(): Promise<PoolClient>;
    query(sql: string | QueryConfig, params?: unknown[]): Promise<any>;
    on(event: "error", listener: (err: Error) => void): this;
    end(): Promise<void>;
  }

  export const types: {
    getTypeParser(oid: number, format?: "text" | "binary"): (value: string) => unknown;
  };
}
