export default async function (ctx) {
  const client = new Fastn({
    connectors: {
      airtable: { orgId: "managed" },
      slack: { orgId: "managed" }
    }
  });

  const input = ctx.input || {};
  const baseId = input.baseId;
  const tableId = input.tableId || "Orders";
  const slackChannel = input.slackChannel;
  const order = input.order || input;

  // 1. Validation
  if (!baseId) throw new Error("Missing required configuration: 'baseId'");
  if (!slackChannel) throw new Error("Missing required configuration: 'slackChannel'");

  const requiredFields = [
    "orderId",
    "customerName",
    "customerEmail",
    "customerPhone",
    "orderValue",
    "orderDate",
    "expectedShipmentDate",
    "orderStatus",
    "paymentStatus"
  ];

  for (const field of requiredFields) {
    if (order[field] === undefined || order[field] === null || order[field] === "") {
      throw new Error(`Missing required order field: '${field}'`);
    }
  }

  // 2. Normalization & Timing Calculations
  const now = Date.now();
  const orderTime = new Date(order.orderDate).getTime();
  const expectedShipTime = new Date(order.expectedShipmentDate).getTime();
  const daysSinceOrder = (now - orderTime) / (1000 * 60 * 60 * 24);
  const hoursUntilShipment = (expectedShipTime - now) / (1000 * 60 * 60);
  const isOverdue = expectedShipTime < now;
  const statusNorm = String(order.orderStatus).trim();
  const paymentNorm = String(order.paymentStatus).trim();
  const trackingNumber = order.trackingNumber ? String(order.trackingNumber).trim() : "";
  const hasTracking = trackingNumber.length > 0;

  // 3. Deterministic Risk Level & Root Cause Classification
  let riskLevel = "Normal";
  let riskReason = "Order is progressing normally within standard operating SLA.";
  let recommendedAction = "No intervention required. Standard automated tracking active.";

  // Delivered-but-not-received: carrier says Delivered, customer says otherwise.
  const disputed = order.deliveryDisputed === true || String(order.deliveryDisputed).toLowerCase() === "true";

  if (statusNorm.toLowerCase() === "delivered" && disputed) {
    riskLevel = "Critical";
    riskReason = "Marked Delivered by the carrier, but the customer reports the parcel was not received.";
    recommendedAction = "Open a carrier investigation (request proof of delivery/GPS), contact the customer, and reship or refund if unresolved.";
  } else if (isOverdue && statusNorm.toLowerCase() === "processing") {
    riskLevel = "Critical";
    riskReason = `Expected shipment date (${String(order.expectedShipmentDate).split("T")[0]}) has passed, but status is still Processing.`;
    recommendedAction = "Escalate to fulfillment warehouse lead immediately to expedite dispatch and update customer.";
  } else if (paymentNorm.toLowerCase() === "paid" && statusNorm.toLowerCase() === "processing" && daysSinceOrder >= 5) {
    riskLevel = "Critical";
    riskReason = `Payment was confirmed ${Math.floor(daysSinceOrder)} days ago, but the order has shown zero fulfillment progress.`;
    recommendedAction = "Verify inventory availability with warehouse and send proactive delay notice to customer.";
  } else if ((statusNorm.toLowerCase() === "shipped" || statusNorm.toLowerCase() === "fulfilled") && !hasTracking) {
    riskLevel = "High Risk";
    riskReason = "Order is marked as Shipped, but carrier tracking information is missing.";
    recommendedAction = "Retrieve carrier tracking number from dispatch desk and attach it to customer record.";
  } else if (paymentNorm.toLowerCase() === "failed" && statusNorm.toLowerCase() === "processing") {
    riskLevel = "High Risk";
    riskReason = "Payment failed, but the order remains in active processing workflow.";
    recommendedAction = "Halt picking/packing immediately and prompt customer to update payment details.";
  } else if (hoursUntilShipment > 0 && hoursUntilShipment <= 24 && statusNorm.toLowerCase() === "processing") {
    riskLevel = "Medium Risk";
    riskReason = "Expected shipment date is within 24 hours and fulfillment has not commenced.";
    recommendedAction = "Prioritize order in fulfillment queue to prevent SLA breach.";
  } else if (paymentNorm.toLowerCase() === "pending" && daysSinceOrder >= 2) {
    riskLevel = "Medium Risk";
    riskReason = "Payment authorization has remained pending for more than 48 hours.";
    recommendedAction = "Review payment gateway hold status or notify customer.";
  }

  // 4. Upsert into Airtable Operations Board
  let airtableResult;
  try {
    const upsertRes = await client.connector.airtable.upsertRecords({
      baseId: baseId,
      tableIdOrName: tableId,
      fieldsToMergeOn: ["Order ID"],
      typecast: true,
      records: [
        {
          fields: {
            "Order ID": String(order.orderId),
            "Customer Name": String(order.customerName),
            "Customer Phone": String(order.customerPhone),
            "Customer Email": String(order.customerEmail),
            "Order Value": Number(order.orderValue),
            "Order Date": String(order.orderDate).split("T")[0],
            "Expected Shipment Date": String(order.expectedShipmentDate).split("T")[0],
            "Order Status": statusNorm,
            "Payment Status": paymentNorm,
            "Tracking Number": trackingNumber,
            "Risk Level": riskLevel,
            "Risk Reason": riskReason,
            "Recommended Action": recommendedAction,
            "Last Evaluated": new Date().toISOString()
          }
        }
      ]
    });
    airtableResult = upsertRes.output;
  } catch (err) {
    throw new Error(`Airtable operations board update failed: ${err.message || String(err)}`);
  }

  // 5. Send Slack Alert for High Risk and Critical
  let alertSent = false;
  let alertDetails = null;

  if (riskLevel === "Critical" || riskLevel === "High Risk") {
    const badge = riskLevel === "Critical" ? "🚨 CRITICAL" : "⚠️ HIGH RISK";
    const alertText = `${badge} *RescueFlow Order Intervention Alert*\n` +
      `*Order ID:* ${order.orderId}\n` +
      `*Customer:* ${order.customerName} (${order.customerEmail})\n` +
      `*Order Value:* $${Number(order.orderValue).toFixed(2)}\n` +
      `*Status:* ${statusNorm} | *Payment:* ${paymentNorm}\n` +
      `*Risk Reason:* ${riskReason}\n` +
      `*Recommended Action:* ${recommendedAction}`;

    try {
      const slackRes = await client.connector.slack.createChatPostMessage({
        channel: slackChannel,
        text: alertText
      });
      alertSent = Boolean(slackRes.output?.ok);
      alertDetails = {
        channel: slackChannel,
        ts: slackRes.output?.ts
      };
    } catch (err) {
      alertDetails = {
        error: `Slack alert dispatch failed: ${err.message || String(err)}`
      };
    }
  }

  return {
    success: true,
    orderId: order.orderId,
    customerName: order.customerName,
    riskLevel: riskLevel,
    riskReason: riskReason,
    recommendedAction: recommendedAction,
    airtableRecordId: airtableResult?.records?.[0]?.id,
    isCreated: (airtableResult?.createdRecords?.length || 0) > 0,
    isUpdated: (airtableResult?.updatedRecords?.length || 0) > 0,
    alertSent: alertSent,
    alertDetails: alertDetails,
    evaluatedAt: new Date().toISOString()
  };
}