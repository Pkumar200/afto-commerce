import { Client } from "@elastic/elasticsearch";

declare global {
  // eslint-disable-next-line no-var
  var __esClient: Client | undefined;
}

export function getEsClient() {
  if (global.__esClient) return global.__esClient;
  const node = process.env.ELASTICSEARCH_URL;
  if (!node) throw new Error("Missing ELASTICSEARCH_URL");

  global.__esClient = new Client({
    node,
  });

  return global.__esClient;
}

