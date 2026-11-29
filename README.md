# RescueFlow

## Proactive E-Commerce Order Intervention Automation

RescueFlow is an automated e-commerce operations workflow built with Fastn that identifies risky orders before they turn into customer complaints.

It evaluates incoming order data, classifies operational risk, maintains an Airtable operations board, and automatically alerts the operations team through Slack when immediate intervention is required.

---

## Problem

E-commerce teams often discover fulfillment problems only after a customer complains.

Common issues include:

- Orders remaining in processing after their expected shipment date
- Paid orders showing no fulfillment progress
- Shipped orders missing tracking information
- Failed payments remaining in the fulfillment workflow
- Orders approaching shipment deadlines without progress

Manually monitoring every order is inefficient and makes it easy for high-risk cases to be missed.

---

## Solution

RescueFlow continuously evaluates order information using deterministic business rules.

Each order is classified as:

- Normal
- Medium Risk
- High Risk
- Critical

Every evaluated order is written to an Airtable operations board.

When an order becomes **High Risk or Critical**, RescueFlow automatically sends a Slack alert containing:

- Order ID
- Customer information
- Order value
- Current status
- Payment status
- Risk reason
- Recommended action

This allows the operations team to intervene before the issue escalates.

---

## Workflow

Order Input  
↓  
Input Validation  
↓  
Normalization & Timing Analysis  
↓  
Risk Classification Engine  
↓  
Airtable Upsert  
↓  
Risk Decision  
↓  
High Risk / Critical → Slack Alert  
Normal / Medium Risk → No Alert

---

## Risk Detection Rules

### Critical

An order is classified as Critical when:

- **Delivered but not received:** the carrier marks it Delivered while the customer disputes receipt (`deliveryDisputed: true`).
- Its expected shipment date has passed while it is still Processing.
- Payment has been confirmed but the order has remained Processing for five or more days.

### High Risk

An order becomes High Risk when:

- It is marked Shipped/Fulfilled but has no tracking information.
- Payment has Failed while the order remains Processing.

### Medium Risk

An order becomes Medium Risk when:

- Its expected shipment time is within 24 hours while it is still Processing.
- Payment has remained Pending for at least two days.

### Normal

Orders that do not meet the intervention conditions remain Normal.

---

## Integrations

### Fastn

Fastn serves as the orchestration layer for RescueFlow. It receives order data, validates the request, executes the risk engine, and coordinates downstream actions.

### Airtable

Airtable acts as the operations board where evaluated orders and their risk information are stored.

RescueFlow uses **Order ID as the merge key**, allowing existing orders to be updated instead of creating duplicate records.

### Slack

Slack provides immediate operational alerts.

Only High Risk and Critical orders generate alerts, preventing unnecessary notification noise.

---

## Reliability

RescueFlow includes several safeguards:

- Required-field validation
- Deterministic risk classification
- Airtable upsert/deduplication
- Connector error handling
- Conditional Slack notifications
- Structured execution results

Invalid orders are rejected before downstream systems are updated.

---

## Testing

The workflow was tested with multiple scenarios including:

- Overdue Processing order → Critical
- Shipped order without tracking → High Risk
- Healthy order → Normal
- Existing Order ID → Existing Airtable record updated
- Missing required field → Request rejected

---

## Technology

- Fastn
- JavaScript
- Airtable
- Slack

---

## Example

A paid order remains in Processing after its expected shipment date.

RescueFlow:

1. Receives the order.
2. Detects that the shipment deadline has passed.
3. Classifies the order as Critical.
4. Updates the Airtable operations board.
5. Sends an immediate Slack alert.
6. Provides the operations team with a recommended intervention.

---

## Dashboard (`dashboard/index.html`)

A dependency-free operations dashboard. Open the file in any browser; no build or install.

![Dashboard](Screenshots/1-dashboard.png)

![Disputed deliveries](Screenshots/2-disputed-deliveries.png)

![Critical queue](Screenshots/3-critical-queue.png)

- KPI cards (click to filter), search, investigation-status filter, "Delivered-but-disputed only" toggle.
- Click an order to see why it was flagged and the recommended action, then move it through **Open → Investigating → Resolved** with a timestamped timeline and notes. Sort by risk, value or age. Everything is saved in the browser (localStorage), not in Airtable.
- **Evaluate order** form: validates input; an existing Order ID updates the record instead of duplicating it.
- **Demo vs live:** out of the box it runs in *Demo mode* with 10 sample orders (tagged "Demo"), using a local copy of the same rules. Under **Fastn settings** you can enter your published workflow's endpoint URL, Airtable base ID, table and Slack channel; orders are then POSTed to the real workflow and tagged "Live (Fastn)". Settings stay in your browser; no secrets belong in the page (Airtable/Slack credentials live in Fastn's managed connectors).

> **Not verified:** the Fastn workflow, Airtable and Slack calls need the original Fastn/Airtable/Slack accounts, so they were not executed in this finish pass. The new Delivered-but-disputed rule in `rescueflow-order-intervention.js` was added without changing Airtable fields (it only changes Risk Level/Reason). The dashboard's live-endpoint response parsing assumes the workflow returns the JSON the script returns (`riskLevel`, `alertSent`, …), optionally wrapped in `data`/`output`; check it against your endpoint.

## Run

1. Fastn: paste `rescueflow-order-intervention.js` into the workflow (Airtable + Slack managed connectors). Input: `baseId`, `tableId` (default `Orders`), `slackChannel`, and `order` fields (`orderId, customerName, customerEmail, customerPhone, orderValue, orderDate, expectedShipmentDate, orderStatus, paymentStatus, trackingNumber?, deliveryDisputed?`).
2. Dashboard: double-click `dashboard/index.html`.

---

## 2-minute demo script

**0:00 Problem.** "A courier marks a parcel Delivered. The customer says it never arrived. Nobody notices until the complaint or chargeback."

**0:20 Detection.** Point at the four intro cards, then the KPI row: "Every order is scored by deterministic rules in a Fastn workflow: disputed deliveries, overdue shipments, missing tracking, failed or stalled payments."

**0:45 Discrepancy.** Tick *Delivered-but-disputed only*. Open RF-1002: "Carrier says delivered, customer says no. Critical, with the reason and a recommended action."

**1:10 Workflow.** "In production Fastn validates the order, upserts Airtable by Order ID, and posts a Slack alert for High/Critical." Show the Airtable screenshot/board.

**1:25 Investigation.** Set RF-1002 to *Investigating*, add a note ("Requested carrier proof of delivery"), then *Resolved*; the *Unresolved cases* KPI drops.

**1:45 Live add.** *Evaluate order* → enter a Delivered order with "not received" ticked → it appears as Critical.

**1:55 Close.** "Rescue Flow turns a silent delivery discrepancy into a tracked case before it becomes a complaint."

---

## Future Improvements

Potential future extensions include:

- Direct Shopify or ShipStation ingestion
- Scheduled automatic order monitoring
- Configurable risk thresholds
- Customer notification automation
- Analytics dashboards
- Historical risk reporting
- Additional fulfillment and CRM integrations

---

## Project

**RescueFlow Order Intervention**

Built as a Fastn-powered e-commerce operations automation.