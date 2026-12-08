#!/usr/bin/env node
import { createClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
const token = process.env.WHATSAPP_ACCESS_TOKEN;
const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
const adminPhone = process.env.WHATSAPP_ADMIN_PHONE;
const templateName = process.env.WHATSAPP_ORDER_TEMPLATE;
const language = process.env.WHATSAPP_TEMPLATE_LANGUAGE || "fr";
const version = process.env.WHATSAPP_API_VERSION;
const maxAttempts = Math.min(10, Math.max(1, Number(process.env.WHATSAPP_MAX_ATTEMPTS || 5)));

if (!supabaseUrl || !serviceKey || !token || !phoneNumberId || !adminPhone || !templateName || !version) {
  throw new Error("Set Supabase service credentials and all WhatsApp Cloud API template environment variables.");
}

const supabase = createClient(supabaseUrl, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });
const money = (value) => Number(value).toLocaleString("fr-FR");

async function send(order) {
  const books = order.order_items.map((item) => `${item.product_title_snapshot}${item.product_author_snapshot ? ` — ${item.product_author_snapshot}` : ""} × ${item.quantity} (${money(item.unit_price * item.quantity)} DZD)`).join("; ");
  const address = [order.wilaya_snapshot && `Wilaya: ${order.wilaya_snapshot}`, order.commune_snapshot && `Commune: ${order.commune_snapshot}`, order.delivery_address, order.notes && `Notes: ${order.notes}`].filter(Boolean).join(" · ");
  if (books.length > 1024 || address.length > 1024) throw new Error("Order details exceed the WhatsApp template parameter limit.");
  const parameters = [order.order_number, order.customer_name, order.customer_phone, address,
    books, `${money(order.total)} DZD (livraison ${order.delivery_fee ? `${money(order.delivery_fee)} DZD` : "à confirmer"})`];
  const response = await fetch(`https://graph.facebook.com/${encodeURIComponent(version)}/${encodeURIComponent(phoneNumberId)}/messages`, {
    method: "POST", cache: "no-store", signal: AbortSignal.timeout(10000),
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", recipient_type: "individual", to: adminPhone, type: "template",
      template: { name: templateName, language: { code: language }, components: [{ type: "body", parameters: parameters.map((text) => ({ type: "text", text })) }] } }),
  });
  if (!response.ok) throw new Error(`WhatsApp Cloud API returned HTTP ${response.status}`);
}

const { data: logs, error: logsError } = await supabase.from("order_notification_logs")
  .select("order_id,attempts,status").in("status", ["pending", "failed"]).lt("attempts", maxAttempts)
  .order("updated_at").limit(50);
if (logsError) throw logsError;
let sent = 0, failed = 0;
for (const log of logs || []) {
  const attempts = Number(log.attempts) + 1;
  try {
    const { data: order, error } = await supabase.from("orders")
      .select("order_number,total,delivery_fee,customer_name,customer_phone,delivery_address,wilaya_snapshot,commune_snapshot,notes,order_items(product_title_snapshot,product_author_snapshot,quantity,unit_price)")
      .eq("id", log.order_id).single();
    if (error) throw error;
    await send(order);
    const { error: updateError } = await supabase.from("order_notification_logs").update({ status: "sent", attempts, sent_at: new Date().toISOString(), last_error: null, updated_at: new Date().toISOString() }).eq("order_id", log.order_id);
    if (updateError) throw updateError;
    sent += 1;
    console.log(`Sent WhatsApp order notification for ${order.order_number}`);
  } catch (error) {
    const message = (error instanceof Error ? error.message : String(error)).slice(0, 500);
    const { error: updateError } = await supabase.from("order_notification_logs").update({ status: "failed", attempts, last_error: message, updated_at: new Date().toISOString() }).eq("order_id", log.order_id);
    if (updateError) console.error(`Could not update failure log for ${log.order_id}: ${updateError.message}`);
    failed += 1;
    console.error(`Retry failed for order ${log.order_id}: ${message}`);
  }
  await new Promise((resolve) => setTimeout(resolve, 1000));
}
console.log(JSON.stringify({ attempted: (logs || []).length, sent, failed, maxAttempts }, null, 2));
