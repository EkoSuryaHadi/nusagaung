declare module "pg" {
  export class Client {
    constructor(config?: any);
    connect(): Promise<void>;
    query(queryText: string, values?: any[]): Promise<{ rows: any[]; fields: { name: string }[] }>;
    end(): Promise<void>;
  }
}
