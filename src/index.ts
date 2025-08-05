import { Client } from '@elastic/elasticsearch';
import dotenv from 'dotenv';
import { Client as PGClient } from 'pg';

dotenv.config();

type ElasticLogItem = {
  catalog_id?: string;
};

type ElasticOrder = {
  items: ElasticLogItem[];
  user_ids: Set<string>;
};

type LogDoc = {
  details?: {
    content_id?: string;
    user_id?: string;
    items?: ElasticLogItem[];
  };
};

type DbEntitlementItem = {
  order_entitlement_id: string;
  catalog_id: string;
};

const {
  ELASTICSEARCH_URL,
  ELASTICSEARCH_USERNAME,
  ELASTICSEARCH_PASSWORD,
  ELASTICSEARCH_INDEX,
  DBHOST,
  DBUSER,
  DBPASS,
  DBNAME,
} = process.env;

if (!ELASTICSEARCH_URL || !ELASTICSEARCH_USERNAME || !ELASTICSEARCH_PASSWORD || !ELASTICSEARCH_INDEX || !DBHOST || !DBUSER || !DBPASS || !DBNAME) {
  console.error('Missing required environment variables.');
  process.exit(1);
}

const esClient = new Client({
  node: ELASTICSEARCH_URL,
  auth: {
    username: ELASTICSEARCH_USERNAME,
    password: ELASTICSEARCH_PASSWORD,
  },
});

const dbClient = new PGClient({
  host: DBHOST,
  user: DBUSER,
  password: DBPASS,
  database: DBNAME,
  ssl: { rejectUnauthorized: false },
});

async function fetchElasticLogs(): Promise<Record<string, ElasticOrder>> {
  const result = await esClient.search<LogDoc>({
    index: ELASTICSEARCH_INDEX!,
    size: 2000,
    query: {
      bool: {
        must: [
          { match_phrase: { message: 'Order Activation Received' } },
          { match_phrase: { 'details.environmentId': '8dc4bdae-c6d0-4c24-8f08-aec37f1202e6' } },
        ],
      },
    },
    _source: [
      'details.content_id',
      'details.user_id',
      'details.items.catalog_id',
    ],
  });

  const map: Record<string, ElasticOrder> = {};

  for (const hit of result.hits.hits) {
    const d = (hit as any)._source?.details;
    const orderId = d?.content_id?.match(/exam_order-\d+/)?.[0];
    if (!orderId) continue;

    if (!map[orderId]) {
      map[orderId] = { items: [], user_ids: new Set<string>() };
    }

    if (d?.user_id) {
      map[orderId].user_ids.add(d.user_id);
    }

    const items = d?.items ?? [];
    for (const it of items) {
      if (!map[orderId].items.find((x) => x.catalog_id === it.catalog_id)) {
        map[orderId].items.push(it);
      }
    }
  }

  return map;
}

async function fetchDbRecords(): Promise<DbEntitlementItem[]> {
  await dbClient.connect();
  const res = await dbClient.query<DbEntitlementItem>(
    `SELECT order_entitlement_id, catalog_id FROM order_entitlements_items`
  );
  await dbClient.end();
  return res.rows.map(row => ({
    order_entitlement_id: row.order_entitlement_id.match(/exam_order-\d+/)?.[0] || row.order_entitlement_id,
    catalog_id: row.catalog_id,
  }));
}

(async () => {
  console.log('Forensic comparison: Elasticsearch vs Database');
  try {
    const esByOrder = await fetchElasticLogs();
    const dbRows = await fetchDbRecords();

    const dbByOrder = dbRows.reduce<Record<string, DbEntitlementItem[]>>((acc, r) => {
      acc[r.order_entitlement_id] = acc[r.order_entitlement_id] || [];
      acc[r.order_entitlement_id].push(r);
      return acc;
    }, {});

    const esOrderIds = new Set(Object.keys(esByOrder));
    const dbOrderIds = new Set(Object.keys(dbByOrder));

    const elasticOnlyOrders = [...esOrderIds].filter(id => !dbOrderIds.has(id));
    const dbOrders = [...dbOrderIds];

    console.log(`\n Summary`);
    console.log(`DB Orders (${dbOrders.length}): ${dbOrders.join(', ')}`);
    console.log(`Elastic-only Orders (${elasticOnlyOrders.length}): ${elasticOnlyOrders.join(', ')}`);

    if (elasticOnlyOrders.length > 0) {
      console.log(`\n Details of Elastic-only Orders:`);
      for (const orderId of elasticOnlyOrders) {
        const entry = esByOrder[orderId];
        const userIds = Array.from(entry.user_ids).join(', ') || '-';
        const catalogIds = entry.items.map(i => i.catalog_id).filter(Boolean).join(', ') || '-';
        console.log(`  - ${orderId} | Users: ${userIds} | Catalog IDs: ${catalogIds}`);
      }
    }

    console.log('\n Forensic comparison complete.');
  } catch (err) {
    console.error(' Error:', err);
  }
})();