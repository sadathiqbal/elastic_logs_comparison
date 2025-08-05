# Goethe Logs Auditor

## Description

This project performs a forensic comparison between:

- **Published exam orders** in **Elasticsearch** logs (`Order Activation Received` messages), and  
- **Entitlement records** stored in the **PostgreSQL database**.

It identifies discrepancies — specifically, **orders present in logs but deleted from the database**, which can help detect unintended or fraudulent unpublishing of orders.

---

## Getting Started

### 1. Clone the Project

```bash
git clone <your-repo-url>
cd goethe-logs-auditor
```

---

### 2. Install Dependencies

```bash
yarn install
```

---

### 3. Set Up Environment Variables

Create a `.env` file at the root of the project and paste the credentials provided to you (available from `iqbal@axinom.com`).  
Example structure:

```env
# Elasticsearch
ELASTICSEARCH_URL=https://<your-elastic-url>
ELASTICSEARCH_USERNAME=your_username
ELASTICSEARCH_PASSWORD=your_password

# PostgreSQL
DBHOST=audio-exams-stage.postgres.database.azure.com
DBUSER=entitlement_service_owner
DBPASS=your_password
DBNAME=entitlement_service
```

---

### 4. Run the Auditor

```bash
yarn dev
```

This will:
- Fetch all relevant logs from `.ds-logs-goethe-entitlement-service-*`
- Fetch all rows from the `order_entitlements_items` table
- Compare order IDs
- Print a detailed and summarized forensic analysis.

---

## Output Summary

You’ll receive:

- Total orders in the **database**
- Total orders **only in Elasticsearch**
- A detailed breakdown of each unmatched order:  
  - `exam_order-<id>`  
  - Associated user(s)  
  - Catalog IDs
